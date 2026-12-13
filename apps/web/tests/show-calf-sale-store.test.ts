import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Actor, Animal, Property, Ulid } from "@galaxy-farm/core";
import { repositoryFor, users, type Database } from "@galaxy-farm/infra-db";
import type { ProgramEnrollment } from "@galaxy-farm/module-business";

/**
 * A show calf's sale as her owner reads it, against real Postgres (SHOW-R12;
 * the owner, 2026-12-10: "yes they see the sale price"). What only a database
 * can say: the sale is kept on her enrollment and comes back, her owner is
 * given the price and the day, and nothing else of the sale leaves the farm.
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
const { ownerShowCalves } = await import("../lib/glxy-portal-store.js");

const MIGRATIONS_DIR = join(process.cwd(), "packages/infrastructure/db/migrations");
const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const CALF = "01ARZ3NDEKTSV4RRFFQ69G5FC1" as Ulid;
const ENROLLMENT = "01ARZ3NDEKTSV4RRFFQ69G5FE1" as Ulid;
const OTHER = "01ARZ3NDEKTSV4RRFFQ69G5FE2" as Ulid;
const MADE = new Date("2026-11-01T12:00:00Z");
const CAME = new Date("2027-01-04T18:00:00Z");
const SOLD = new Date("2027-03-06T18:00:00Z");
const NOW = new Date("2027-03-10T18:00:00Z");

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
    "truncate table properties, users, contacts, animals, program_enrollments, customer_contacts, sync_field_meta, sync_audit",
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
      ask: { kind: "breeding", headCount: 1 },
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

async function seedCalf(ownerId: Ulid) {
  await repositoryFor<Animal>(db, "animals").save({
    id: CALF,
    propertyId: PROPERTY,
    createdAt: MADE,
    updatedAt: MADE,
    species: "cattle",
    status: "boarding",
    ownership: "client",
    ownerId,
    sex: "male",
    name: "Comet",
    dobIsEstimate: false,
    safetyLevel: 1,
    photoKeys: [],
  } as Animal);
}

async function seedEnrollment(
  ownerId: Ulid,
  extra: Partial<ProgramEnrollment> = {},
  id = ENROLLMENT,
) {
  await repositoryFor<ProgramEnrollment>(db, "programEnrollments").save({
    id,
    propertyId: PROPERTY,
    createdAt: MADE,
    updatedAt: MADE,
    animalId: CALF,
    customerId: ownerId,
    halterColor: "#1f3a5f",
    startDate: CAME,
    packages: ["showing_service"],
    dailyFeedRate: { cents: 1000 },
    dailyServiceRate: { cents: 1500 },
    active: true,
    ...extra,
  } as ProgramEnrollment);
}

const SALE = {
  price: { cents: 240_000 },
  buyerName: "Marlow Feed and Grain",
  weightLb: 1284,
  withdrawal: {
    clearsOn: new Date("2027-03-12T06:00:00Z"),
    product: "Draxxin",
    reason: "Sold to a breeder, not for slaughter",
  },
};

describe("a show calf's sale, as her owner reads it", () => {
  it("keeps the sale on her enrollment and reads it back", async () => {
    const { ownerId } = await signUp("edwin@example.com");
    await seedCalf(ownerId);
    await seedEnrollment(ownerId, { active: false, endedOn: SOLD, sale: SALE });

    const [kept] = await repositoryFor<ProgramEnrollment>(db, "programEnrollments").list({
      propertyId: PROPERTY,
    });
    expect(kept?.sale?.price).toEqual({ cents: 240_000 });
    expect(kept?.sale?.buyerName).toBe("Marlow Feed and Grain");
    expect(kept?.sale?.weightLb).toBe(1284);
    expect(kept?.sale?.withdrawal?.reason).toBe("Sold to a breeder, not for slaughter");
  });

  it("gives her owner the price and the day, and the bill stopped on that day", async () => {
    const { userId, ownerId } = await signUp("edwin@example.com");
    await seedCalf(ownerId);
    await seedEnrollment(ownerId, { active: false, endedOn: SOLD, sale: SALE });

    const view = await ownerShowCalves(actorFor(userId), NOW, db);

    expect(view.calves).toHaveLength(1);
    const calf = view.calves[0]!;
    expect(calf.soldFor).toEqual({ cents: 240_000 });
    expect(calf.endedOn).toEqual(SOLD);
    // 4 January to 6 March, both days counted, and not a day more four days on.
    expect(calf.bill.days).toBe(62);
    expect(calf.bill.total).toEqual({ cents: 62 * 2500 });
  });

  it("keeps the buyer, her weight and the withdrawal note with the farm", async () => {
    const { userId, ownerId } = await signUp("edwin@example.com");
    await seedCalf(ownerId);
    await seedEnrollment(ownerId, { active: false, endedOn: SOLD, sale: SALE });

    const sent = JSON.stringify(await ownerShowCalves(actorFor(userId), NOW, db));

    expect(sent).not.toContain("Marlow");
    expect(sent).not.toContain("1284");
    expect(sent).not.toContain("Draxxin");
    expect(sent).not.toContain("not for slaughter");
  });

  it("says nothing of a sale for a calf that went home or is still here", async () => {
    const { userId, ownerId } = await signUp("edwin@example.com");
    await seedCalf(ownerId);
    await seedEnrollment(ownerId, { active: false, endedOn: SOLD });
    await seedEnrollment(ownerId, {}, OTHER);

    const view = await ownerShowCalves(actorFor(userId), NOW, db);

    expect(view.calves).toHaveLength(2);
    expect(view.calves.map((calf) => calf.soldFor)).toEqual([undefined, undefined]);
  });

  it("shows another customer nothing of it", async () => {
    const { ownerId } = await signUp("edwin@example.com");
    const other = await signUp("someone.else@example.com");
    await seedCalf(ownerId);
    await seedEnrollment(ownerId, { active: false, endedOn: SOLD, sale: SALE });

    const view = await ownerShowCalves(actorFor(other.userId), NOW, db);

    expect(view.calves).toEqual([]);
  });
});
