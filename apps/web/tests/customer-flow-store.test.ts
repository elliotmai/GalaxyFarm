import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Actor, Animal, Contact, Property, Ulid } from "@galaxy-farm/core";
import { repositoryFor, users, type Database } from "@galaxy-farm/infra-db";
import type { BreedingGroup, GroupDropOff } from "@galaxy-farm/module-cattle";

/**
 * The customer flow against real Postgres (spec §5.7, Eli 2026-11-30): a
 * customer signs up and lists their cows, the farm gets in touch, then adds
 * them to a group with a service and each cow's sire and calf. What only a
 * database can say: that each step refuses to run out of order, that the
 * writes land through the push path, and that turning someone away keeps
 * their account.
 */

vi.mock("@/lib/change-stamp", async () => {
  const { applyPush } = await import("@galaxy-farm/infra-db");
  return {
    applyPushAndMark: (...args: Parameters<typeof applyPush>) => applyPush(...args),
    markChanged: async () => undefined,
    currentStamp: async () => undefined,
  };
});

const { signUpCustomer, mergeOwners, repointed, combined } = await import("../lib/portal-store.js");
const { HERD_CLASH_MESSAGE, ownerCows, saveOwnerCow, removeOwnerCow, setOwnerSire } =
  await import("../lib/owner-cattle-store.js");
const { logContact, requestsFor, createRequest, turnAwayRequest } =
  await import("../lib/request-store.js");
const { addToGroup, addCustomerByHand, customersBoard, openAskSummary } =
  await import("../lib/customer-flow-store.js");
const { customerView } = await import("../lib/account-store.js");

const MIGRATIONS_DIR = join(process.cwd(), "packages/infrastructure/db/migrations");
const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const FARMER = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const GROUP = "01ARZ3NDEKTSV4RRFFQ69G5FG1" as Ulid;
const MADE = new Date("2026-11-01T12:00:00Z");
const NOW = new Date("2026-11-30T18:00:00Z");

let client: PGlite;
let db: Database;

beforeAll(async () => {
  client = new PGlite();
  for (const file of readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    for (const statement of readFileSync(join(MIGRATIONS_DIR, file), "utf8")
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s !== "")) {
      await client.exec(statement);
    }
  }
  db = drizzle(client) as unknown as Database;
}, 60_000);

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  await client.exec(
    "truncate table properties, users, contacts, animals, cattle_profiles, breeding_groups, group_drop_offs, service_requests, customer_contacts, breeding_records, sync_field_meta, sync_audit",
  );
  await repositoryFor<Property>(db, "properties").save({
    id: PROPERTY,
    propertyId: PROPERTY,
    createdAt: MADE,
    updatedAt: MADE,
    name: "Home place",
    timezone: "America/Chicago",
    latitude: 33.05,
    longitude: -97.44,
  } as Property);
  await repositoryFor<BreedingGroup>(db, "breedingGroups").save({
    id: GROUP,
    propertyId: PROPERTY,
    createdAt: MADE,
    updatedAt: MADE,
    name: "December Group",
    startsOn: new Date("2026-12-02T18:00:00Z"),
    animalIds: [],
  } as BreedingGroup);
});

async function signUp(email = "edwin@example.com") {
  const result = await signUpCustomer(
    {
      name: "Edwin Ruiz",
      email,
      phone: "512 555 0199",
      passwordHash: "x".repeat(60),
      ask: { kind: "breeding", headCount: 6 },
    },
    NOW,
    db,
  );
  expect(result.ok).toBe(true);
  const userId = (result as { id: Ulid }).id;
  const [row] = await db.select().from(users).where(eq(users.id, userId));
  return { userId, ownerId: row!.contactId as Ulid };
}

const actorFor = (userId: Ulid): Actor => ({ id: userId, role: "customer", propertyId: PROPERTY });

describe("signing up", () => {
  it("makes the owner and the first ask at once, so they can list cows straight away", async () => {
    const { userId, ownerId } = await signUp();
    const owner = await repositoryFor<Contact>(db, "contacts").findById(ownerId);
    expect(owner?.tags).toEqual(["customer"]);
    const asks = await requestsFor(PROPERTY, ownerId, db);
    expect(asks.map((ask) => [ask.kind, ask.headCount, ask.status])).toEqual([
      ["breeding", 6, "requested"],
    ]);
    const view = await customerView(actorFor(userId), NOW, db);
    expect(view.state).toBe("linked");
    expect(view.contactedOn).toBeUndefined();
  });

  it("will not take an email that already has a live account", async () => {
    await signUp();
    const again = await signUpCustomer(
      {
        name: "Someone",
        email: "EDWIN@example.com",
        passwordHash: "x".repeat(60),
        ask: { kind: "boarding", headCount: 1 },
      },
      NOW,
      db,
    );
    expect(again).toEqual({ ok: false, reason: "taken" });
  });
});

describe("the owner's cattle", () => {
  it("lists a cow with no tag by color and brand, with her calf, as expected", async () => {
    const { userId, ownerId } = await signUp();
    const saved = await saveOwnerCow(
      {
        propertyId: PROPERTY,
        ownerId,
        userId,
        cow: {
          tag: "",
          color: "Black baldy",
          identification: "Lazy M, left hip",
          breed: "Angus",
          bornMonth: "2020-03",
        },
        calf: { tag: "", color: "Black", sex: "male", ageYears: 0 },
      },
      NOW,
      db,
    );
    expect(saved).toEqual({ ok: true, id: expect.any(String) });
    const [cow] = await ownerCows(PROPERTY, ownerId, db);
    expect(cow).toMatchObject({
      tag: "No tag",
      color: "Black baldy",
      identification: "Lazy M, left hip",
      breed: "Angus",
      status: "expected",
      editable: true,
    });
    expect(cow?.calf).toMatchObject({ color: "Black", sex: "male" });
    // Not on the place, so nowhere in the herd's own counts.
    const animals = await repositoryFor<Animal>(db, "animals").list({ propertyId: PROPERTY });
    expect(animals.every((animal) => animal.status === "expected")).toBe(true);
  });

  it("refuses a cow with no color", async () => {
    const { userId, ownerId } = await signUp();
    const saved = await saveOwnerCow(
      { propertyId: PROPERTY, ownerId, userId, cow: { tag: "12", color: " " } },
      NOW,
      db,
    );
    expect(saved).toEqual({ ok: false, error: "Give her color." });
  });

  it("lets two untagged cows of one color in, and still refuses two tagged duplicates", async () => {
    const { userId, ownerId } = await signUp();
    const first = await saveOwnerCow(
      { propertyId: PROPERTY, ownerId, userId, cow: { tag: "", color: "Red" } },
      NOW,
      db,
    );
    expect(first.ok).toBe(true);
    // Untagged cows may repeat a color: no tag means no way to tell them apart in the database.
    const second = await saveOwnerCow(
      { propertyId: PROPERTY, ownerId, userId, cow: { tag: "", color: "red " } },
      NOW,
      db,
    );
    expect(second.ok).toBe(true);
    const herd = await repositoryFor<Animal>(db, "animals").list({ propertyId: PROPERTY });
    const untaggedReds = herd.filter(
      (animal) =>
        animal.ownerId === ownerId &&
        (animal.tagNumber ?? "") === "" &&
        animal.color?.trim().toLowerCase() === "red",
    );
    expect(untaggedReds).toHaveLength(2);

    // Tagged duplicates are still refused, by the app and by the index.
    const tagged = await saveOwnerCow(
      { propertyId: PROPERTY, ownerId, userId, cow: { tag: "58", color: "Black" } },
      NOW,
      db,
    );
    expect(tagged.ok).toBe(true);
    const taggedAgain = await saveOwnerCow(
      { propertyId: PROPERTY, ownerId, userId, cow: { tag: " 58 ", color: "black" } },
      NOW,
      db,
    );
    expect(taggedAgain).toEqual({ ok: false, error: HERD_CLASH_MESSAGE });
  });
});

describe("getting in touch, then the group", () => {
  async function ready() {
    const { userId, ownerId } = await signUp();
    const saved = await saveOwnerCow(
      {
        propertyId: PROPERTY,
        ownerId,
        userId,
        cow: { tag: "E1", color: "Red" },
        calf: { tag: "E1c", color: "Red", sex: "female" },
      },
      NOW,
      db,
    );
    const [ask] = await requestsFor(PROPERTY, ownerId, db);
    const [cow] = await ownerCows(PROPERTY, ownerId, db);
    return { userId, ownerId, cowId: saved.id!, calfId: cow!.calf!.id, askId: ask!.id };
  }

  const add = (askId: Ulid, cowId: Ulid, calfId: Ulid) =>
    addToGroup(
      {
        propertyId: PROPERTY,
        actorId: FARMER,
        requestId: askId,
        groupId: GROUP,
        service: "own_cidr",
        ownerPullsCidrs: true,
        cows: [
          { animalId: cowId, sireName: "Deer Valley Growth Fund", semenSource: "order", calfId },
        ],
        droppedOffOn: new Date("2026-12-01T18:00:00Z"),
      },
      NOW,
      db,
    );

  it("will not add anyone to a group before the farm has been in touch", async () => {
    const { askId, cowId, calfId } = await ready();
    expect(await add(askId, cowId, calfId)).toEqual({
      ok: false,
      error: "Mark that you got in touch with them first.",
    });
    // A try that got nobody is logged and changes nothing.
    await logContact(
      {
        propertyId: PROPERTY,
        requestId: askId,
        byUserId: FARMER,
        method: "call",
        reached: false,
        at: NOW,
      },
      NOW,
      db,
    );
    expect((await add(askId, cowId, calfId)).ok).toBe(false);
  });

  it("adds them with the service, each cow's sire and calf, and the owner can change the sire", async () => {
    const { userId, ownerId, askId, cowId, calfId } = await ready();
    await logContact(
      {
        propertyId: PROPERTY,
        requestId: askId,
        byUserId: FARMER,
        method: "text",
        reached: true,
        at: NOW,
        note: "6 head, Dec group",
      },
      NOW,
      db,
    );
    const view = await customerView(actorFor(userId), NOW, db);
    expect(view.contactedOn).toEqual(NOW);

    expect(await add(askId, cowId, calfId)).toEqual({ ok: true });
    const [drop] = await repositoryFor<GroupDropOff>(db, "groupDropOffs").list({
      propertyId: PROPERTY,
    });
    expect(drop).toMatchObject({
      ownerId,
      service: "own_cidr",
      ownerPullsCidrs: true,
      // A pair is one head: the calf rides on her plan, not the head list.
      animalIds: [cowId],
      cows: [
        { animalId: cowId, sireName: "Deer Valley Growth Fund", semenSource: "order", calfId },
      ],
    });
    expect((await requestsFor(PROPERTY, ownerId, db))[0]?.status).toBe("approved");

    const later = new Date(NOW.getTime() + 60 * 60 * 1000);
    const changed = await setOwnerSire(
      {
        propertyId: PROPERTY,
        ownerId,
        userId,
        dropOffId: drop!.id,
        animalId: cowId,
        sireName: "Other bull",
        semenSource: "owner",
      },
      later,
      db,
    );
    expect(changed.ok).toBe(true);
    const after = await repositoryFor<GroupDropOff>(db, "groupDropOffs").findById(drop!.id);
    expect(after?.cows?.[0]).toMatchObject({
      sireName: "Other bull",
      semenSource: "owner",
      calfId,
    });

    // Planned into a group: the owner asks the farm to take her off.
    const removed = await removeOwnerCow(
      { propertyId: PROPERTY, ownerId, userId, id: cowId },
      NOW,
      db,
    );
    expect(removed.ok).toBe(false);

    const home = await customerView(actorFor(userId), NOW, db);
    expect(home.groups[0]?.service).toBe("I put the CIDRs in myself");
    expect(home.groups[0]?.cows[0]).toMatchObject({ sireName: "Other bull", bred: false });
  });

  it("needs a new contact for every group, returning customers too", async () => {
    const { userId, ownerId } = await ready();
    const second = await createRequest(
      {
        propertyId: PROPERTY,
        userId,
        contactId: ownerId,
        customerName: "Edwin",
        kind: "breeding",
        headCount: 2,
      },
      NOW,
      db,
    );
    expect(second.status).toBe("requested");
  });
});

describe("turning away and merging", () => {
  it("turns an ask away and keeps the account", async () => {
    const { userId, ownerId } = await signUp();
    const [ask] = await requestsFor(PROPERTY, ownerId, db);
    expect(
      await turnAwayRequest(
        { propertyId: PROPERTY, id: ask!.id, reply: "Full this round" },
        NOW,
        db,
      ),
    ).toBe(true);
    const [row] = await db.select().from(users).where(eq(users.id, userId));
    expect(row?.deletedAt).toBeNull();
    expect(row?.active).toBe(true);
    expect((await requestsFor(PROPERTY, ownerId, db))[0]).toMatchObject({
      status: "declined",
      reply: "Full this round",
    });
  });

  it("merges a sign-up into the owner on file, moving login, asks and cows", async () => {
    const existing = "01ARZ3NDEKTSV4RRFFQ69G5FC1" as Ulid;
    await repositoryFor<Contact>(db, "contacts").save({
      id: existing,
      propertyId: PROPERTY,
      createdAt: MADE,
      updatedAt: MADE,
      name: "Edwin Ruiz",
      tags: ["customer"],
      phones: [],
      emails: [{ label: "Email", address: "edwin@example.com" }],
    } as Contact);
    const { userId, ownerId } = await signUp();
    await saveOwnerCow(
      { propertyId: PROPERTY, ownerId, userId, cow: { tag: "E1", color: "Red" } },
      NOW,
      db,
    );

    expect(
      await mergeOwners(
        { propertyId: PROPERTY, from: ownerId, into: existing, actorId: FARMER },
        NOW,
        db,
      ),
    ).toEqual({ ok: true });
    const [row] = await db.select().from(users).where(eq(users.id, userId));
    expect(row?.contactId).toBe(existing);
    expect((await requestsFor(PROPERTY, existing, db)).length).toBe(1);
    expect((await ownerCows(PROPERTY, existing, db)).map((cow) => cow.tag)).toEqual(["E1"]);
    expect(
      (await repositoryFor<Contact>(db, "contacts").findById(ownerId))?.deletedAt,
    ).toBeDefined();
  });
});

describe("customers the farm adds by hand", () => {
  it("adds an owner with no account and a contacted ask, then their cows", async () => {
    const added = await addCustomerByHand(
      {
        propertyId: PROPERTY,
        actorId: FARMER,
        name: "Walt Hollis",
        phone: "(940) 555-0101",
        ask: { kind: "breeding", headCount: 4 },
        talked: { method: "in_person", at: NOW, note: "At the sale barn" },
      },
      NOW,
      db,
    );
    expect(added).toMatchObject({ ok: true, existing: false });
    const ownerId = (added as { ownerId: Ulid }).ownerId;
    const [ask] = await requestsFor(PROPERTY, ownerId, db);
    expect(ask).toMatchObject({ status: "contacted", headCount: 4, userId: FARMER });

    const cow = await saveOwnerCow(
      {
        propertyId: PROPERTY,
        ownerId,
        userId: FARMER,
        by: "farm",
        cow: { tag: "W12", color: "Red" },
      },
      NOW,
      db,
    );
    expect(cow.ok).toBe(true);
    const board = await customersBoard(PROPERTY, NOW, db);
    const card = board.owners.find((owner) => owner.id === ownerId);
    expect(card).toMatchObject({ name: "Walt Hollis", signedUp: false });
    expect(card?.cows.map((c) => c.tag)).toEqual(["W12"]);
    expect(card?.log[0]).toMatchObject({ reached: true, method: "in_person" });
  });

  it("gives the ask to somebody already on file with the same phone", async () => {
    const first = await addCustomerByHand(
      {
        propertyId: PROPERTY,
        actorId: FARMER,
        name: "Walt Hollis",
        phone: "940 555 0101",
        ask: { kind: "breeding", headCount: 4 },
      },
      NOW,
      db,
    );
    const again = await addCustomerByHand(
      {
        propertyId: PROPERTY,
        actorId: FARMER,
        name: "Walter Hollis",
        phone: "+1 (940) 555-0101",
        ask: { kind: "boarding", headCount: 2 },
      },
      new Date(NOW.getTime() + 60_000),
      db,
    );
    expect(again).toMatchObject({
      ok: true,
      existing: true,
      ownerId: (first as { ownerId: Ulid }).ownerId,
    });
    const asks = await requestsFor(PROPERTY, (first as { ownerId: Ulid }).ownerId, db);
    expect(asks.map((ask) => ask.status)).toEqual(["requested", "requested"]);
  });

  it("refuses a customer with no name", async () => {
    const result = await addCustomerByHand(
      {
        propertyId: PROPERTY,
        actorId: FARMER,
        name: "  ",
        ask: { kind: "breeding", headCount: 4 },
      },
      NOW,
      db,
    );
    expect(result).toEqual({ ok: false, error: "Give their name." });
  });
});

describe("merging two entries for one person", () => {
  const A = "01ARZ3NDEKTSV4RRFFQ69G5FA1" as Ulid;
  const B = "01ARZ3NDEKTSV4RRFFQ69G5FB1" as Ulid;

  it("repoints plain and nested fields, and leaves others alone", () => {
    expect(repointed({ ownerId: A, other: A }, ["ownerId"], A, B)).toEqual({
      ownerId: B,
      other: A,
    });
    expect(
      repointed({ cutLines: [{ buyerId: A }, { buyerId: B }] }, ["cutLines.buyerId"], A, B),
    ).toEqual({ cutLines: [{ buyerId: B }, { buyerId: B }] });
    expect(repointed({ ownerId: B }, ["ownerId"], A, B)).toBeUndefined();
  });

  it("keeps the phones, emails and tags only the duplicate had", () => {
    const base = {
      id: B,
      propertyId: PROPERTY,
      createdAt: MADE,
      updatedAt: MADE,
      name: "Edwin Waller",
      phones: [{ label: "", number: "555-0100" }],
      emails: [{ label: "", address: "E@x.com" }],
      tags: ["buyer"],
    } as unknown as Contact;
    const dupe = {
      ...base,
      id: A,
      name: "Edwin",
      phones: [
        { label: "", number: "555-0100" },
        { label: "cell", number: "555-0199" },
      ],
      emails: [{ label: "", address: "e@x.com" }],
      tags: ["hauler"],
      notes: "Brings his own trailer",
    } as unknown as Contact;
    const kept = combined(base, dupe);
    expect(kept.name).toBe("Edwin Waller");
    expect(kept.phones.map((phone) => phone.number)).toEqual(["555-0100", "555-0199"]);
    expect(kept.emails).toHaveLength(1);
    expect(kept.tags).toEqual(["buyer", "hauler"]);
    expect(kept.notes).toBe("Brings his own trailer");
  });
});

describe("the asks Today's Needs you counts", () => {
  it("counts the open asks, and drops one once it is turned away", async () => {
    expect((await openAskSummary(PROPERTY, db)).count).toBe(0);

    const { ownerId } = await signUp();
    const open = await openAskSummary(PROPERTY, db);
    expect(open.count).toBe(1);
    expect(open.lines[0]).toBe("Edwin Ruiz · Breeding, 6 head");
    expect(open.unavailable).toBe(false);

    const [ask] = await requestsFor(PROPERTY, ownerId, db);
    expect(
      await turnAwayRequest({ propertyId: PROPERTY, id: ask!.id, reply: "Not this year" }, NOW, db),
    ).toBe(true);
    expect((await openAskSummary(PROPERTY, db)).count).toBe(0);
  });
});
