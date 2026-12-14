import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Actor, Animal, Property, Ulid } from "@galaxy-farm/core";
import { repositoryFor, users, type Database } from "@galaxy-farm/infra-db";
import type { CalvingRecord, CattleProfile, GroupDropOff } from "@galaxy-farm/module-cattle";

/**
 * A customer's calf, against real Postgres: the portal can edit its own calf
 * (name, tag, color, sex) and is refused for anybody else's, the birth date and
 * dam stay the farm's, and the calf shows in the portal view with its dam.
 */

vi.mock("@/lib/change-stamp", async () => {
  const { applyPush } = await import("@galaxy-farm/infra-db");
  return {
    applyPushAndMark: (...args: Parameters<typeof applyPush>) => applyPush(...args),
    markChanged: async () => undefined,
    currentStamp: async () => undefined,
  };
});

const { signUpCustomer } = await import("../lib/portal-store.js");
const { saveOwnerCalf, ownerCows } = await import("../lib/owner-cattle-store.js");
const { customerView } = await import("../lib/account-store.js");

const MIGRATIONS_DIR = join(process.cwd(), "packages/infrastructure/db/migrations");
const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const COW = "01ARZ3NDEKTSV4RRFFQ69G5FC1" as Ulid;
const CALF = "01ARZ3NDEKTSV4RRFFQ69G5FF1" as Ulid;
const CALVING = "01ARZ3NDEKTSV4RRFFQ69G5FV1" as Ulid;
const MADE = new Date("2026-11-01T12:00:00Z");
const NOW = new Date("2027-03-10T18:00:00Z");
// A day after the seed, as an edit is in real use: the seed is not a tie to break.
const LATER = new Date("2027-03-11T18:00:00Z");
const FORTY_DAYS_AGO = new Date(NOW.getTime() - 40 * 86_400_000);

let client: PGlite;
let db: Database;

beforeAll(async () => {
  // The server reads a stamp from the future as now (sync push), so the
  // server's clock is set after this file's dates, as it would be in use.
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date("2027-03-12T00:00:00Z"));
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
  vi.useRealTimers();
  await client.close();
});

beforeEach(async () => {
  await client.exec(
    "truncate table properties, users, contacts, animals, cattle_profiles, calving_records, customer_contacts, sync_field_meta, sync_audit",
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
});

async function signUp(email: string) {
  const result = await signUpCustomer(
    {
      name: "Edwin Ruiz",
      email,
      phone: "512 555 0199",
      passwordHash: "x".repeat(60),
      ask: { kind: "breeding", headCount: 2 },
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

/** A drop-off of the cow, dropped off the day before NOW, present unless picked up. */
async function seedDrop(
  ownerId: Ulid,
  extra: { pickedUpOn?: Date; cows?: readonly { animalId: Ulid; calfId?: Ulid }[] },
) {
  await repositoryFor<GroupDropOff>(db, "groupDropOffs").save({
    id: "01ARZ3NDEKTSV4RRFFQ69G5FD1" as Ulid,
    propertyId: PROPERTY,
    createdAt: MADE,
    updatedAt: MADE,
    groupId: "01ARZ3NDEKTSV4RRFFQ69G5FG1",
    ownerId,
    droppedOffOn: new Date(NOW.getTime() - 86_400_000),
    animalIds: [COW],
    ...extra,
  } as unknown as GroupDropOff);
}

/** A cow of theirs on the farm, her calf (born 40 days ago, no tag yet), and the calving that made it. */
async function seedCowAndCalf(ownerId: Ulid) {
  const animals = repositoryFor<Animal>(db, "animals");
  await animals.save({
    id: COW,
    propertyId: PROPERTY,
    createdAt: MADE,
    updatedAt: MADE,
    species: "cattle",
    status: "active",
    ownership: "client",
    ownerId,
    sex: "female",
    tagNumber: "75",
    color: "Green",
    dobIsEstimate: false,
    safetyLevel: 1,
    photoKeys: [],
  } as Animal);
  await animals.save({
    id: CALF,
    propertyId: PROPERTY,
    createdAt: NOW,
    updatedAt: NOW,
    species: "cattle",
    status: "active",
    ownership: "client",
    ownerId,
    sex: "male",
    dob: FORTY_DAYS_AGO,
    color: "Black",
    dobIsEstimate: false,
    safetyLevel: 1,
    photoKeys: [],
  } as Animal);
  await repositoryFor<CattleProfile>(db, "cattleProfiles").save({
    id: "01ARZ3NDEKTSV4RRFFQ69G5FQ1" as Ulid,
    propertyId: PROPERTY,
    createdAt: NOW,
    updatedAt: NOW,
    animalId: CALF,
    breedComposition: [],
    geneticTests: [],
    registrations: [],
    dam: { kind: "animal", id: COW },
  } as CattleProfile);
  await repositoryFor<CalvingRecord>(db, "calvingRecords").save({
    id: CALVING,
    propertyId: PROPERTY,
    createdAt: NOW,
    updatedAt: NOW,
    damId: COW,
    date: FORTY_DAYS_AGO,
    calvingEase: 1,
    vigor: "vigorous",
    assisted: false,
    calfAnimalId: CALF,
  } as CalvingRecord);
}

describe("a customer's calf", () => {
  it("can be named, tagged, colored and sexed by its owner, and keeps its birth date and dam", async () => {
    const { ownerId } = await signUp("edwin@example.com");
    await seedCowAndCalf(ownerId);

    const saved = await saveOwnerCalf(
      {
        propertyId: PROPERTY,
        ownerId,
        userId: ownerId,
        id: CALF,
        calf: {
          name: "Winnie",
          tag: "77",
          color: "Black baldy",
          identification: "",
          breed: "",
          sex: "female",
        } as never,
      },
      LATER,
      db,
    );
    expect(saved).toMatchObject({ ok: true, id: CALF });

    const calf = await repositoryFor<Animal>(db, "animals").findById(CALF);
    expect(calf).toMatchObject({
      name: "Winnie",
      tagNumber: "77",
      color: "Black baldy",
      sex: "female",
      status: "active",
    });
    expect(calf?.dob?.toISOString()).toBe(FORTY_DAYS_AGO.toISOString());
    const profile = (
      await repositoryFor<CattleProfile>(db, "cattleProfiles").list({ propertyId: PROPERTY })
    ).find((p) => p.animalId === CALF);
    expect(profile?.dam).toEqual({ kind: "animal", id: COW });
  });

  it("refuses a calf that is not theirs, and a calf with no dam on file", async () => {
    const first = await signUp("edwin@example.com");
    await seedCowAndCalf(first.ownerId);
    const second = await signUp("bob@example.com");

    const stranger = await saveOwnerCalf(
      {
        propertyId: PROPERTY,
        ownerId: second.ownerId,
        userId: second.userId,
        id: CALF,
        calf: {
          name: "Mine now",
          tag: "",
          color: "Red",
          identification: "",
          breed: "",
          sex: "male",
        } as never,
      },
      NOW,
      db,
    );
    expect(stranger).toEqual({ ok: false, error: "That calf is not one of yours." });

    // The cow is theirs but has no dam: she is not a calf, so she is refused too.
    const notACalf = await saveOwnerCalf(
      {
        propertyId: PROPERTY,
        ownerId: first.ownerId,
        userId: first.userId,
        id: COW,
        calf: {
          name: "",
          tag: "75",
          color: "Green",
          identification: "",
          breed: "",
          sex: "female",
        } as never,
      },
      NOW,
      db,
    );
    expect(notACalf).toEqual({ ok: false, error: "That calf is not one of yours." });
  });

  it("refuses a calf with neither tag nor color, so it can still be found", async () => {
    const { ownerId } = await signUp("edwin@example.com");
    await seedCowAndCalf(ownerId);
    const result = await saveOwnerCalf(
      {
        propertyId: PROPERTY,
        ownerId,
        userId: ownerId,
        id: CALF,
        calf: {
          name: "Nameless",
          tag: "",
          color: "",
          identification: "",
          breed: "",
          sex: "male",
        } as never,
      },
      NOW,
      db,
    );
    expect(result.ok).toBe(false);
  });

  it("names both twins at the cow's side when her drop-off named only one", async () => {
    const TWIN = "01ARZ3NDEKTSV4RRFFQ69G5FF2" as Ulid;
    const { userId, ownerId } = await signUp("edwin@example.com");
    await seedCowAndCalf(ownerId);
    const calf = await repositoryFor<Animal>(db, "animals").findById(CALF);
    await repositoryFor<Animal>(db, "animals").save({
      ...(calf as Animal),
      id: TWIN,
      sex: "female",
      tagNumber: "76",
      color: "Red",
    });
    // Each calf the flow makes gets its dam on its papers.
    await repositoryFor<CattleProfile>(db, "cattleProfiles").save({
      id: "01ARZ3NDEKTSV4RRFFQ69G5FQ2" as Ulid,
      propertyId: PROPERTY,
      createdAt: NOW,
      updatedAt: NOW,
      animalId: TWIN,
      breedComposition: [],
      geneticTests: [],
      registrations: [],
      dam: { kind: "animal", id: COW },
    } as CattleProfile);
    const calving = await repositoryFor<CalvingRecord>(db, "calvingRecords").findById(CALVING);
    await repositoryFor<CalvingRecord>(db, "calvingRecords").save({
      ...(calving as CalvingRecord),
      twin: { vigor: "vigorous", sex: "female", animalId: TWIN },
    });
    // The plan for her visit names the first calf only.
    await seedDrop(ownerId, { cows: [{ animalId: COW, calfId: CALF }] });

    const view = await customerView(actorFor(userId), NOW, db);

    expect(view.calves.map((one) => one.id).sort()).toEqual([CALF, TWIN].sort());
    const cow = view.animals.find((one) => one.id === COW);
    expect(cow?.calfAtSide).toContain(" and ");
    expect(cow?.calfAtSide).toContain("76");
    expect(view.cows.map((one) => one.id)).not.toContain(TWIN);
  });

  it("shows in the portal under its dam, and not as a cow of its own", async () => {
    const { userId, ownerId } = await signUp("edwin@example.com");
    await seedCowAndCalf(ownerId);
    await seedDrop(ownerId, {});

    const view = await customerView(actorFor(userId), NOW, db);
    expect(view.cows.map((cow) => cow.id)).not.toContain(CALF);
    expect(view.calves).toEqual([
      expect.objectContaining({
        id: CALF,
        status: "with_dam",
        dam: "75",
        damId: COW,
        sex: "male",
        color: "Black",
      }),
    ]);
    expect(view.calves[0]?.bornOn?.toISOString()).toBe(FORTY_DAYS_AGO.toISOString());
  });

  it("is not here when she was never brought, and her calf is at home with her", async () => {
    const { userId, ownerId } = await signUp("edwin@example.com");
    await seedCowAndCalf(ownerId);

    const view = await customerView(actorFor(userId), NOW, db);
    expect(view.animals.find((cow) => cow.id === COW)?.here).toBe(false);
    expect(view.calves[0]?.status).toBe("home");
  });

  it("is not here once she has been picked up, though her drop-off is on record", async () => {
    const { userId, ownerId } = await signUp("edwin@example.com");
    await seedCowAndCalf(ownerId);
    await seedDrop(ownerId, { pickedUpOn: LATER });

    const view = await customerView(actorFor(userId), NOW, db);
    expect(view.animals.find((cow) => cow.id === COW)?.here).toBe(false);
    expect(view.calves[0]?.status).toBe("home");
  });

  it("keeps the calf off the owner's cow list, since it is the calf on her", async () => {
    const { ownerId } = await signUp("edwin@example.com");
    await seedCowAndCalf(ownerId);
    const cows = await ownerCows(PROPERTY, ownerId, db, NOW);
    expect(cows.map((cow) => cow.id)).toEqual([COW]);
  });
});
