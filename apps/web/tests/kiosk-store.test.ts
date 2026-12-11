import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Actor, Animal, Ulid, Zone, ZoneAssignment } from "@galaxy-farm/core";
import { kioskDevices, repositoryFor, type Database } from "@galaxy-farm/infra-db";
import type { CattleProfile } from "@galaxy-farm/module-cattle";
import type { EggLog } from "@galaxy-farm/module-poultry";

import type { FeedPurchase, FeedType } from "@galaxy-farm/module-feed";

import { logEggsForKiosk, moveAnimalForKiosk, removeEggLogForKiosk } from "../lib/kiosk-store.js";
import { logHay, takeBackHay } from "../lib/office-store.js";

/**
 * What a kiosk's browser may write, against real Postgres (spec §4.3, §4.4).
 *
 * The write path goes through `applyPush` rather than a plain insert, so the
 * property that matters is whether the row that lands is the one Postgres
 * actually merged — not whether a mock was called with the right arguments.
 */

const MIGRATIONS_DIR = join(process.cwd(), "packages/infrastructure/db/migrations");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const OTHER_PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP2" as Ulid;
const NOW = new Date("2026-06-15T12:00:00Z");

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5G${String(n).padStart(2, "0")}` as Ulid;

let client: PGlite;
let db: Database;

const base = (recordId: Ulid, propertyId: Ulid = PROPERTY) => ({
  id: recordId,
  propertyId,
  createdAt: NOW,
  updatedAt: NOW,
});

const kioskActor = (overrides: Partial<Actor> = {}): Actor => ({
  id: id(90),
  role: "kiosk",
  propertyId: PROPERTY,
  deviceId: id(90),
  ...overrides,
});

const saveZone = (recordId: Ulid, overrides: Partial<Zone> = {}) =>
  repositoryFor<Zone>(db, "zones").save({
    ...base(recordId),
    name: "North Trap",
    type: "pasture",
    indoor: false,
    baselineSafetyLevel: 1,
    waterSourceIds: [],
    resting: false,
    active: true,
    ...overrides,
  } as Zone);

const saveAnimal = (recordId: Ulid, overrides: Partial<Animal> = {}) =>
  repositoryFor<Animal>(db, "animals").save({
    ...base(recordId),
    species: "cattle",
    name: "Dolly",
    sex: "female",
    dobIsEstimate: false,
    status: "active",
    ownership: "own",
    safetyLevel: 1,
    photoKeys: [],
    ...overrides,
  } as Animal);

/** A live, paired kiosk device row — the row every real `kiosk`-role Actor corresponds to. */
const pairDevice = (recordId: Ulid, propertyId: Ulid = PROPERTY) =>
  db.insert(kioskDevices).values({
    id: recordId,
    propertyId,
    createdAt: NOW,
    updatedAt: NOW,
    name: "Barn TV",
    tokenHash: "test-hash",
    pairingCode: null,
    pairingExpiresAt: null,
    pairedAt: NOW,
  });

const saveAssignment = (recordId: Ulid, overrides: Partial<ZoneAssignment>) =>
  repositoryFor<ZoneAssignment>(db, "zoneAssignments").save({
    ...base(recordId),
    animalId: id(1),
    zoneId: id(2),
    periodFrom: NOW,
    slot: "outside",
    ...overrides,
  } as ZoneAssignment);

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
    "truncate table zones, animals, zone_assignments, egg_logs, feed_types, feed_purchases, kiosk_devices, sync_field_meta, sync_audit",
  );
  // Every `kioskActor()` below carries this id — a real `kiosk`-role Actor
  // only ever exists because `authenticateDevice` found a live row for it, so
  // the write paths' own liveness check (`assertLiveDevice`) expects one too.
  await pairDevice(id(90));
});

describe("removeEggLogForKiosk", () => {
  const logged = async (at: Date = NOW) => {
    const outcome = await logEggsForKiosk(kioskActor(), { count: 7 }, at, db);
    if (!outcome.ok) throw new Error(outcome.reason);
    return outcome.id;
  };
  const stored = (logId: Ulid) => repositoryFor<EggLog>(db, "eggLogs").findById(logId);

  it("takes a collection back as a tombstone, not a delete", async () => {
    const logId = await logged();

    const outcome = await removeEggLogForKiosk(kioskActor(), logId, NOW, db);

    expect(outcome.ok).toBe(true);
    expect((await stored(logId))?.deletedAt).toBeInstanceOf(Date);
  });

  it("leaves a collection older than a day to the owner", async () => {
    const logId = await logged(new Date(NOW.getTime() - 25 * 3600_000));

    const outcome = await removeEggLogForKiosk(kioskActor(), logId, NOW, db);

    expect(outcome.ok).toBe(false);
    expect((await stored(logId))?.deletedAt).toBeUndefined();
  });

  it("refuses a screen on another property, and one that cannot log eggs", async () => {
    const logId = await logged();
    await pairDevice(id(91), OTHER_PROPERTY);

    const elsewhere = await removeEggLogForKiosk(
      kioskActor({ id: id(91), deviceId: id(91), propertyId: OTHER_PROPERTY }),
      logId,
      NOW,
      db,
    );
    const sitter = await removeEggLogForKiosk(kioskActor({ role: "housesitter" }), logId, NOW, db);

    expect(elsewhere.ok).toBe(false);
    expect(sitter.ok).toBe(false);
    expect((await stored(logId))?.deletedAt).toBeUndefined();
  });
});

describe("takeBackHay", () => {
  const HAY = id(70);
  const office = { propertyId: PROPERTY, deviceId: "office-screen" };
  const stored = (loadId: Ulid) =>
    repositoryFor<FeedPurchase>(db, "feedPurchases").findById(loadId);

  beforeEach(async () => {
    await repositoryFor<FeedType>(db, "feedTypes").save({
      ...base(HAY),
      name: "Round bales",
      category: "hay",
      unit: "round_bale",
      reorderLeadDays: 7,
      active: true,
    } as FeedType);
  });

  const putIn = async (at: Date = NOW) => {
    const outcome = await logHay({ ...office, feedTypeId: HAY, quantity: 10 }, at, db);
    if (!outcome.ok) throw new Error(outcome.reason);
    return outcome.id;
  };

  it("takes a load just put in back off, as a tombstone", async () => {
    const loadId = await putIn();

    const outcome = await takeBackHay(
      { ...office, id: loadId },
      new Date(NOW.getTime() + 60_000),
      db,
    );

    expect(outcome.ok).toBe(true);
    expect((await stored(loadId))?.deletedAt).toBeInstanceOf(Date);
  });

  it("leaves a load alone after a quarter of an hour, and another property's always", async () => {
    const loadId = await putIn();

    const late = await takeBackHay(
      { ...office, id: loadId },
      new Date(NOW.getTime() + 16 * 60_000),
      db,
    );
    const elsewhere = await takeBackHay(
      { ...office, propertyId: OTHER_PROPERTY, id: loadId },
      NOW,
      db,
    );

    expect(late.ok).toBe(false);
    expect(elsewhere.ok).toBe(false);
    expect((await stored(loadId))?.deletedAt).toBeUndefined();
  });
});

describe("logEggsForKiosk", () => {
  it("writes a fresh log, attributed to the device", async () => {
    const outcome = await logEggsForKiosk(
      kioskActor(),
      { breakdown: [{ color: "brown", size: "large", count: 1 }] },
      NOW,
      db,
    );

    expect(outcome.ok).toBe(true);

    const logs = await repositoryFor<EggLog>(db, "eggLogs").list({ propertyId: PROPERTY });
    expect(logs).toHaveLength(1);
    expect(logs[0]?.total).toBe(1);
    expect(logs[0]?.breakdown).toEqual([{ color: "brown", size: "large", count: 1 }]);
  });

  it("logs a bare count of one when no breakdown is given — the 'Other' button", async () => {
    const outcome = await logEggsForKiosk(kioskActor(), {}, NOW, db);
    expect(outcome.ok).toBe(true);

    const logs = await repositoryFor<EggLog>(db, "eggLogs").list({ propertyId: PROPERTY });
    expect(logs[0]?.total).toBe(1);
    expect(logs[0]?.breakdown).toEqual([]);
  });

  it("logs a whole collection as one row of that many, with no breakdown", async () => {
    const outcome = await logEggsForKiosk(kioskActor(), { count: 14 }, NOW, db);
    expect(outcome.ok).toBe(true);

    const logs = await repositoryFor<EggLog>(db, "eggLogs").list({ propertyId: PROPERTY });
    expect(logs).toHaveLength(1);
    expect(logs[0]?.total).toBe(14);
    expect(logs[0]?.breakdown).toEqual([]);
  });

  it.each([0, -3, 2.5, 501])("refuses a count of %s", async (count) => {
    const outcome = await logEggsForKiosk(kioskActor(), { count }, NOW, db);
    expect(outcome.ok).toBe(false);

    const logs = await repositoryFor<EggLog>(db, "eggLogs").list({ propertyId: PROPERTY });
    expect(logs).toHaveLength(0);
  });

  it("two taps write two independent rows, not a read-modify-write of one", async () => {
    await logEggsForKiosk(kioskActor(), {}, NOW, db);
    await logEggsForKiosk(kioskActor(), {}, new Date(NOW.getTime() + 1000), db);

    const logs = await repositoryFor<EggLog>(db, "eggLogs").list({ propertyId: PROPERTY });
    expect(logs).toHaveLength(2);
  });

  it("refuses an actor without eggs.log — a housesitter, say", async () => {
    const outcome = await logEggsForKiosk(kioskActor({ role: "housesitter" }), {}, NOW, db);

    expect(outcome.ok).toBe(false);
    const logs = await repositoryFor<EggLog>(db, "eggLogs").list({ propertyId: PROPERTY });
    expect(logs).toHaveLength(0);
  });

  it("attributes an owner or member using /kiosk themselves, who has no deviceId", async () => {
    const outcome = await logEggsForKiosk(
      { id: id(91), role: "owner", propertyId: PROPERTY },
      {},
      NOW,
      db,
    );
    expect(outcome.ok).toBe(true);
  });
});

describe("moveAnimalForKiosk", () => {
  it("closes the open assignment and opens a new one in the target zone", async () => {
    await saveZone(id(2), { name: "North Trap" });
    await saveZone(id(3), { name: "South Trap" });
    await saveAnimal(id(1));
    await saveAssignment(id(4), { animalId: id(1), zoneId: id(2), periodFrom: NOW });

    const outcome = await moveAnimalForKiosk(
      kioskActor(),
      { animalId: id(1), zoneId: id(3) },
      new Date(NOW.getTime() + 60_000),
      db,
    );

    expect(outcome.ok).toBe(true);

    const assignments = await repositoryFor<ZoneAssignment>(db, "zoneAssignments").list({
      propertyId: PROPERTY,
    });
    const closed = assignments.find((a) => a.id === id(4));
    const opened = assignments.find((a) => a.id !== id(4));

    expect(closed?.periodTo).toBeDefined();
    expect(opened?.zoneId).toBe(id(3));
    expect(opened?.periodTo).toBeUndefined();
  });

  it("brings her unweaned calf along, and leaves a weaned one behind", async () => {
    await saveZone(id(2), { name: "North Trap" });
    await saveZone(id(3), { name: "South Trap" });
    await saveAnimal(id(1));
    await saveAnimal(id(5), { name: "Bandit", sex: "male", dob: new Date("2026-04-01T00:00:00Z") });
    await saveAnimal(id(6), { name: "Old", sex: "male", dob: new Date("2026-02-01T00:00:00Z") });
    await saveAssignment(id(4), { animalId: id(1), zoneId: id(2), periodFrom: NOW });
    await saveAssignment(id(7), { animalId: id(5), zoneId: id(2), periodFrom: NOW });
    await saveAssignment(id(8), { animalId: id(6), zoneId: id(2), periodFrom: NOW });
    const profiles = repositoryFor<CattleProfile>(db, "cattleProfiles");
    await profiles.save({
      ...base(id(9)),
      animalId: id(5),
      dam: { kind: "animal", id: id(1) },
    } as unknown as CattleProfile);
    await profiles.save({
      ...base(id(10)),
      animalId: id(6),
      dam: { kind: "animal", id: id(1) },
      weanedOn: new Date("2026-06-01T00:00:00Z"),
    } as unknown as CattleProfile);

    const outcome = await moveAnimalForKiosk(
      kioskActor(),
      { animalId: id(1), zoneId: id(3) },
      new Date(NOW.getTime() + 60_000),
      db,
    );
    expect(outcome.ok).toBe(true);

    const assignments = await repositoryFor<ZoneAssignment>(db, "zoneAssignments").list({
      propertyId: PROPERTY,
    });
    const openFor = (animalId: Ulid) =>
      assignments.filter((a) => a.animalId === animalId && a.periodTo === undefined);

    expect(openFor(id(1)).map((a) => a.zoneId)).toEqual([id(3)]);
    expect(openFor(id(5)).map((a) => a.zoneId)).toEqual([id(3)]);
    expect(openFor(id(6)).map((a) => a.zoneId)).toEqual([id(2)]);
  });

  it("refuses when the animal has nowhere it is currently assigned", async () => {
    await saveZone(id(2));
    await saveAnimal(id(1));

    const outcome = await moveAnimalForKiosk(
      kioskActor(),
      { animalId: id(1), zoneId: id(2) },
      NOW,
      db,
    );

    expect(outcome.ok).toBe(false);
  });

  it("refuses a zone from another property", async () => {
    await saveZone(id(2), { propertyId: OTHER_PROPERTY });
    await saveAnimal(id(1));
    await saveAssignment(id(4), { animalId: id(1), zoneId: id(3), periodFrom: NOW });

    const outcome = await moveAnimalForKiosk(
      kioskActor(),
      { animalId: id(1), zoneId: id(2) },
      NOW,
      db,
    );

    expect(outcome.ok).toBe(false);
  });

  it("refuses an actor without animals.move", async () => {
    await saveZone(id(2));
    await saveAnimal(id(1));
    await saveAssignment(id(4), { animalId: id(1), zoneId: id(3), periodFrom: NOW });

    const outcome = await moveAnimalForKiosk(
      kioskActor({ role: "customer" }),
      { animalId: id(1), zoneId: id(2) },
      NOW,
      db,
    );

    expect(outcome.ok).toBe(false);
  });
});
