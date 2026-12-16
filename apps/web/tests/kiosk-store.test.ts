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

import { KEPT_TAP_MAX_AGE_MS, tapTime, tooOldToSend } from "../lib/kiosk-limits.js";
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

  it("writes one collection when the same count arrives twice under its own id", async () => {
    // A count kept with no signal is sent until it is answered, so it can
    // arrive twice. It carries the id the screen made and when it was counted.
    const counted = new Date(NOW.getTime() - 3 * 3_600_000);
    const count = { count: 12, id: id(40), collectedOn: counted };

    const first = await logEggsForKiosk(kioskActor(), count, NOW, db);
    const again = await logEggsForKiosk(kioskActor(), count, new Date(NOW.getTime() + 5000), db);

    expect(first).toEqual({ ok: true, id: id(40) });
    expect(again).toEqual({ ok: true, id: id(40) });
    const logs = await repositoryFor<EggLog>(db, "eggLogs").list({ propertyId: PROPERTY });
    expect(logs).toHaveLength(1);
    expect(logs[0]?.total).toBe(12);
    // On the day they were collected, not the day the signal came back.
    expect(new Date(logs[0]?.collectedOn ?? 0).getTime()).toBe(counted.getTime());
  });

  it("leaves a collection removed since alone when its count arrives again", async () => {
    await logEggsForKiosk(kioskActor(), { count: 12, id: id(40) }, NOW, db);
    await removeEggLogForKiosk(kioskActor(), id(40), new Date(NOW.getTime() + 1000), db);

    const again = await logEggsForKiosk(
      kioskActor(),
      { count: 12, id: id(40) },
      new Date(NOW.getTime() + 2000),
      db,
    );

    expect(again.ok).toBe(true);
    const log = await repositoryFor<EggLog>(db, "eggLogs").findById(id(40));
    expect(log?.deletedAt).toBeDefined();
  });

  it("refuses an id that is another property's collection", async () => {
    await repositoryFor<EggLog>(db, "eggLogs").save({
      ...base(id(41), OTHER_PROPERTY),
      collectedOn: NOW,
      total: 3,
      breakdown: [],
    } as EggLog);

    const outcome = await logEggsForKiosk(kioskActor(), { count: 12, id: id(41) }, NOW, db);

    expect(outcome.ok).toBe(false);
    expect((await repositoryFor<EggLog>(db, "eggLogs").findById(id(41)))?.total).toBe(3);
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

describe("when a tap says it was made", () => {
  const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

  it("is believed for a tap kept with no signal", () => {
    expect(tapTime(ago(3 * 3_600_000), NOW).getTime()).toBe(NOW.getTime() - 3 * 3_600_000);
  });

  it("reads as now when it is missing, not a time, ahead of the clock or over a week old", () => {
    expect(tapTime(undefined, NOW)).toBe(NOW);
    expect(tapTime("yesterday-ish", NOW)).toBe(NOW);
    expect(tapTime(ago(-5 * 60_000), NOW)).toBe(NOW);
    expect(tapTime(ago(KEPT_TAP_MAX_AGE_MS + 1000), NOW)).toBe(NOW);
  });

  it("marks a kept tap over a week old as too old to send, and nothing else", () => {
    expect(tooOldToSend(ago(KEPT_TAP_MAX_AGE_MS + 1000), NOW)).toBe(true);
    expect(tooOldToSend(ago(KEPT_TAP_MAX_AGE_MS - 1000), NOW)).toBe(false);
    expect(tooOldToSend(undefined, NOW)).toBe(false);
    expect(tooOldToSend("yesterday-ish", NOW)).toBe(false);
  });
});

describe("moveAnimalForKiosk", () => {
  it("refuses a cow into a coop or the chute, and says why (Eli, 2026-12-16)", async () => {
    await saveZone(id(2), { name: "North Trap" });
    await saveZone(id(3), { name: "Hen House", type: "coop", indoor: true });
    await saveZone(id(5), { name: "Tub", type: "working_facility" });
    await saveAnimal(id(1));
    await saveAssignment(id(4), { animalId: id(1), zoneId: id(2), periodFrom: NOW });

    const later = new Date(NOW.getTime() + 60_000);
    const coop = await moveAnimalForKiosk(
      kioskActor(),
      { animalId: id(1), zoneId: id(3) },
      later,
      db,
    );
    const chute = await moveAnimalForKiosk(
      kioskActor(),
      { animalId: id(1), zoneId: id(5) },
      later,
      db,
    );

    expect(coop).toEqual({ ok: false, reason: "Only poultry go in a coop." });
    expect(chute.ok).toBe(false);
    // Nothing moved: she is still in the trap.
    const open = (
      await repositoryFor<ZoneAssignment>(db, "zoneAssignments").list({ propertyId: PROPERTY })
    ).filter((assignment) => assignment.periodTo === undefined);
    expect(open.map((assignment) => assignment.zoneId)).toEqual([id(2)]);
  });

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

  it("lets a move made since stand when one kept with no signal arrives late", async () => {
    // Tapped at the barn at noon with no signal. The owner moved her at one.
    // The barn's move arrives at two: it must not put her back.
    await saveZone(id(2), { name: "North Trap" });
    await saveZone(id(3), { name: "South Trap" });
    await saveZone(id(5), { name: "Hospital pen" });
    await saveAnimal(id(1));
    const one = new Date(NOW.getTime() + 3_600_000);
    await saveAssignment(id(4), { animalId: id(1), zoneId: id(2), periodFrom: NOW, periodTo: one });
    await saveAssignment(id(6), { animalId: id(1), zoneId: id(5), periodFrom: one });

    const outcome = await moveAnimalForKiosk(
      kioskActor(),
      { animalId: id(1), zoneId: id(3), late: true },
      new Date(NOW.getTime() + 60_000),
      db,
    );

    expect(outcome).toEqual({ ok: false, reason: "It has been moved again since." });
    const assignments = await repositoryFor<ZoneAssignment>(db, "zoneAssignments").list({
      propertyId: PROPERTY,
    });
    expect(assignments.find((a) => a.periodTo === undefined)?.zoneId).toBe(id(5));
  });

  it("makes a late move at the time it was tapped when nothing has happened since", async () => {
    await saveZone(id(2), { name: "North Trap" });
    await saveZone(id(3), { name: "South Trap" });
    await saveAnimal(id(1));
    await saveAssignment(id(4), { animalId: id(1), zoneId: id(2), periodFrom: NOW });
    const tapped = new Date(NOW.getTime() + 60_000);

    const outcome = await moveAnimalForKiosk(
      kioskActor(),
      { animalId: id(1), zoneId: id(3), late: true },
      tapped,
      db,
    );

    expect(outcome.ok).toBe(true);
    const assignments = await repositoryFor<ZoneAssignment>(db, "zoneAssignments").list({
      propertyId: PROPERTY,
    });
    const opened = assignments.find((a) => a.periodTo === undefined);
    expect(opened?.zoneId).toBe(id(3));
    expect(opened?.periodFrom.getTime()).toBe(tapped.getTime());
  });

  it("changes nothing when the same move arrives twice", async () => {
    await saveZone(id(2), { name: "North Trap" });
    await saveZone(id(3), { name: "South Trap" });
    await saveAnimal(id(1));
    await saveAssignment(id(4), { animalId: id(1), zoneId: id(2), periodFrom: NOW });
    const tapped = new Date(NOW.getTime() + 60_000);
    const move = { animalId: id(1), zoneId: id(3), late: true };

    await moveAnimalForKiosk(kioskActor(), move, tapped, db);
    const again = await moveAnimalForKiosk(kioskActor(), move, tapped, db);

    expect(again.ok).toBe(true);
    const assignments = await repositoryFor<ZoneAssignment>(db, "zoneAssignments").list({
      propertyId: PROPERTY,
    });
    expect(assignments).toHaveLength(2);
    expect(assignments.filter((a) => a.periodTo === undefined)).toHaveLength(1);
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
