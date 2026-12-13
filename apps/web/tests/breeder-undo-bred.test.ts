import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Property, Ulid } from "@galaxy-farm/core";
import { repositoryFor, semenInventory, type Database } from "@galaxy-farm/infra-db";
import type { BreedingGroup, BreedingRecord, SemenInventory } from "@galaxy-farm/module-cattle";

/**
 * Taking a breeding back on the breeder's link, against real Postgres
 * (decision 99, AI-R30): the Undo on "Bred" removes the breeding he just
 * marked and puts back the straw it drew, and nothing else. What only a
 * database can say: that the breeding is a tombstone and not a lost row, that
 * the straw count ends where it began, and that a second tap, a late tap and
 * another farm's link change nothing.
 */

vi.mock("@/lib/change-stamp", async () => {
  const { applyPush } = await import("@galaxy-farm/infra-db");
  return {
    applyPushAndMark: (...args: Parameters<typeof applyPush>) => applyPush(...args),
    markChanged: async () => undefined,
    currentStamp: async () => undefined,
  };
});

const { breederMarkBred, breederUndoBred } = await import("../lib/breeder-store.js");

const MIGRATIONS_DIR = join(process.cwd(), "packages/infrastructure/db/migrations");
const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const OTHER = "01ARZ3NDEKTSV4RRFFQ69G5FP2" as Ulid;
const GROUP = "01ARZ3NDEKTSV4RRFFQ69G5FG1" as Ulid;
const COW = "01ARZ3NDEKTSV4RRFFQ69G5FC1" as Ulid;
const STRAW = "01ARZ3NDEKTSV4RRFFQ69G5FS1" as Ulid;
const MADE = new Date("2026-11-01T12:00:00Z");
/** Breeding days: the group started nine days ago. */
const NOW = new Date("2026-12-11T15:00:00Z");
const base = { propertyId: PROPERTY, createdAt: MADE, updatedAt: MADE };
const link = { propertyId: PROPERTY, deviceId: "breeder:test" };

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
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  await client.exec(
    "truncate table properties, animals, breeding_groups, group_drop_offs, heat_records, breeding_records, semen_inventory, sync_field_meta, sync_audit",
  );
  await repositoryFor<Property>(db, "properties").save({
    ...base,
    id: PROPERTY,
    name: "Home place",
    timezone: "America/Chicago",
  } as Property);
  await repositoryFor<Animal>(db, "animals").save({
    ...base,
    id: COW,
    species: "cattle",
    sex: "female",
    name: "Juniper",
    dobIsEstimate: true,
    status: "active",
    ownership: "own",
    safetyLevel: 1,
    photoKeys: [],
  } as Animal);
  await repositoryFor<BreedingGroup>(db, "breedingGroups").save({
    ...base,
    id: GROUP,
    name: "December Group",
    startsOn: new Date("2026-12-02T18:00:00Z"),
    animalIds: [COW],
  } as BreedingGroup);
  await db.insert(semenInventory).values({
    ...base,
    id: STRAW,
    sireName: "Ridgeline",
    strawsOnHand: 3,
    canister: "2",
  } as never);
});

afterEach(() => {
  vi.useRealTimers();
});

const breedings = () =>
  repositoryFor<BreedingRecord>(db, "breedingRecords").list({ propertyId: PROPERTY });
const straws = async () =>
  (await repositoryFor<SemenInventory>(db, "semenInventory").findById(STRAW))?.strawsOnHand;

async function bred(strawId?: Ulid) {
  const outcome = await breederMarkBred({ ...link, animalId: COW, at: NOW, strawId }, db);
  if (!outcome.ok) throw new Error(outcome.reason);
  // He reads the toast and taps Undo half a minute on.
  vi.setSystemTime(new Date(NOW.getTime() + 30_000));
  return { id: outcome.id as Ulid, drew: outcome.drew === true };
}

describe("taking a breeding back", () => {
  it("removes the breeding and puts the straw it drew back on the count", async () => {
    const mark = await bred(STRAW);
    expect(mark.drew).toBe(true);
    expect(await straws()).toBe(2);
    expect(await breedings()).toHaveLength(1);

    const undone = await breederUndoBred(
      { ...link, by: "breeder:test", breedingId: mark.id, drew: mark.drew },
      db,
    );

    expect(undone).toMatchObject({ ok: true, id: mark.id });
    expect(await breedings()).toEqual([]);
    expect(await straws()).toBe(3);
    // A tombstone, restorable from Trash: not a lost row.
    const row = await repositoryFor<BreedingRecord>(db, "breedingRecords").findById(mark.id);
    expect(row?.deletedAt).toBeInstanceOf(Date);
    expect(row?.deletedReason).toBe("Undone");
  });

  it("returns no second straw on a second tap", async () => {
    const mark = await bred(STRAW);
    const undo = { ...link, by: "breeder:test", breedingId: mark.id, drew: true };

    expect((await breederUndoBred(undo, db)).ok).toBe(true);
    expect((await breederUndoBred(undo, db)).ok).toBe(true);

    expect(await straws()).toBe(3);
  });

  it("returns no straw when marking her drew none", async () => {
    // He said only that she was bred: no bull on the day, none planned.
    const mark = await bred();
    expect(mark.drew).toBe(false);

    expect(
      (await breederUndoBred({ ...link, by: "breeder:test", breedingId: mark.id, drew: true }, db))
        .ok,
    ).toBe(true);

    expect(await breedings()).toEqual([]);
    expect(await straws()).toBe(3);
  });

  it("returns no straw on the caller's word alone", async () => {
    // A breeding that names a straw it never drew: the count had none to give.
    // The straw was last changed weeks before she was marked.
    const marked = {
      ...base,
      id: "01ARZ3NDEKTSV4RRFFQ69G5FB1" as Ulid,
      createdAt: NOW,
      updatedAt: NOW,
      damId: COW,
      method: "AI",
      date: NOW,
      groupId: GROUP,
      semenInventoryId: STRAW,
    } as BreedingRecord;
    await repositoryFor<BreedingRecord>(db, "breedingRecords").save(marked);
    vi.setSystemTime(new Date(NOW.getTime() + 30_000));

    expect(
      (
        await breederUndoBred(
          { ...link, by: "breeder:test", breedingId: marked.id, drew: true },
          db,
        )
      ).ok,
    ).toBe(true);

    expect(await breedings()).toEqual([]);
    expect(await straws()).toBe(3);
  });

  it("is closed after ten minutes, and to another farm's link", async () => {
    const mark = await bred(STRAW);
    const undo = { ...link, by: "breeder:test", breedingId: mark.id, drew: true };

    expect(await breederUndoBred({ ...undo, propertyId: OTHER }, db)).toEqual({
      ok: false,
      reason: "That breeding is not on file.",
    });

    vi.setSystemTime(new Date(NOW.getTime() + 11 * 60_000));
    expect(await breederUndoBred(undo, db)).toEqual({
      ok: false,
      reason: "Too late to take that back here. Ask Eli to fix it.",
    });

    expect(await breedings()).toHaveLength(1);
    expect(await straws()).toBe(2);
  });
});
