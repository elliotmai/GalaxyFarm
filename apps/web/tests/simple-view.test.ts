import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, ChoreTemplate, Property, Task, Ulid } from "@galaxy-farm/core";
import {
  repositoryFor,
  semenInventory,
  tankReadings,
  trips,
  type Database,
} from "@galaxy-farm/infra-db";
import type { HealthRecord, TankReading } from "@galaxy-farm/module-cattle";
import type { FeedConsumption, FeedPurchase, FeedType } from "@galaxy-farm/module-feed";

/**
 * The Simple view against real Postgres (design requirements 2026-12-10, build
 * step 1b): what the old hand's page reads beside the breeding, and the three
 * things it writes. Every write is checked against the farm's own records,
 * whatever the browser sent.
 */

vi.mock("@/lib/change-stamp", async () => {
  const { applyPush } = await import("@galaxy-farm/infra-db");
  return {
    applyPushAndMark: (...args: Parameters<typeof applyPush>) => applyPush(...args),
    markChanged: async () => undefined,
    currentStamp: async () => undefined,
  };
});

const { countFeed, readTank, simpleView, takeBackCount, takeBackReading, tickSitterChore } =
  await import("../lib/simple-view.js");

const MIGRATIONS_DIR = join(process.cwd(), "packages/infrastructure/db/migrations");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const OTHER = "01ARZ3NDEKTSV4RRFFQ69G5FP2" as Ulid;
const HAY = "01ARZ3NDEKTSV4RRFFQ69G5FF1" as Ulid;
const THEIRS = "01ARZ3NDEKTSV4RRFFQ69G5FF2" as Ulid;
const COW = "01ARZ3NDEKTSV4RRFFQ69G5FC1" as Ulid;
const TEMPLATE = "01ARZ3NDEKTSV4RRFFQ69G5FT1" as Ulid;
const HAND = "01ARZ3NDEKTSV4RRFFQ69G5FU9" as Ulid;
/** 9 am on the farm, Friday 11 December. */
const NOW = new Date("2026-12-11T15:00:00Z");
const MADE = new Date("2026-11-01T12:00:00Z");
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
  await client.exec(
    "truncate table properties, feed_types, feed_purchases, feed_consumption, feeding_plans, animals, health_records, tasks, chore_templates, trips, semen_inventory, tank_readings, sync_field_meta, sync_audit",
  );
  await repositoryFor<Property>(db, "properties").save({
    ...base,
    id: PROPERTY,
    name: "Home place",
    timezone: "America/Chicago",
  } as Property);
  await repositoryFor<FeedType>(db, "feedTypes").save({
    ...base,
    id: HAY,
    name: "Round bales",
    category: "hay",
    unit: "round_bale",
    reorderLeadDays: 7,
    active: true,
  } as FeedType);
  await repositoryFor<FeedType>(db, "feedTypes").save({
    ...base,
    propertyId: OTHER,
    id: THEIRS,
    name: "Somebody else's hay",
    category: "hay",
    unit: "round_bale",
    reorderLeadDays: 7,
    active: true,
  } as FeedType);
  await repositoryFor<FeedPurchase>(db, "feedPurchases").save({
    ...base,
    id: "01ARZ3NDEKTSV4RRFFQ69G5FB1" as Ulid,
    feedTypeId: HAY,
    quantity: 20,
    purchasedOn: MADE,
  } as FeedPurchase);
});

const away = (startDate: string, endDate: string) =>
  db.insert(trips).values({
    ...base,
    id: "01ARZ3NDEKTSV4RRFFQ69G5FR1",
    name: "Stock show",
    startDate: new Date(startDate),
    endDate: new Date(endDate),
    whoIsAway: "The family",
    legs: [],
    source: "manual",
  } as never);

const counts = () =>
  repositoryFor<FeedConsumption>(db, "feedConsumption").list({ propertyId: PROPERTY });

describe("counting the feed", () => {
  it("writes a count, and the shelf reads what was counted", async () => {
    expect((await simpleView(PROPERTY, NOW, db)).feed).toMatchObject([
      { name: "Round bales", onHand: 20 },
    ]);

    const outcome = await countFeed({ ...link, feedTypeId: HAY, quantity: 12 }, NOW, db);

    expect(outcome.ok).toBe(true);
    expect(await counts()).toMatchObject([
      { feedTypeId: HAY, quantity: 12, kind: "correction", usedOn: NOW },
    ]);
    const [line] = (await simpleView(PROPERTY, NOW, db)).feed;
    expect(line).toMatchObject({ onHand: 12, countedOn: NOW });
  });

  it("takes zero as a real count", async () => {
    expect((await countFeed({ ...link, feedTypeId: HAY, quantity: 0 }, NOW, db)).ok).toBe(true);
    expect((await simpleView(PROPERTY, NOW, db)).feed[0]).toMatchObject({
      onHand: 0,
      overUsed: false,
      countedOn: NOW,
    });
  });

  it("refuses a number that is no count, and a feed that is not this farm's", async () => {
    for (const quantity of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const outcome = await countFeed({ ...link, feedTypeId: HAY, quantity }, NOW, db);
      expect(outcome).toMatchObject({
        ok: false,
        reason: "Enter how many are there now, zero or more, like 12.",
      });
    }
    expect(
      await countFeed({ ...link, feedTypeId: HAY, quantity: 1_000_000 }, NOW, db),
    ).toMatchObject({
      ok: false,
      reason: "That is more than a shelf holds. Check the number and enter it again.",
    });
    expect(await countFeed({ ...link, feedTypeId: THEIRS, quantity: 3 }, NOW, db)).toMatchObject({
      ok: false,
      reason: "That feed is not on the shelf any more.",
    });
    expect(await counts()).toEqual([]);
  });
});

describe("reading the tank", () => {
  const straws = () =>
    db.insert(semenInventory).values({
      ...base,
      id: "01ARZ3NDEKTSV4RRFFQ69G5FS1",
      sireName: "Ridgeline",
      strawsOnHand: 12,
      canister: "2",
    } as never);

  it("says there is nothing to read when no tank holds straws", async () => {
    expect((await simpleView(PROPERTY, NOW, db)).tanks).toEqual([]);
    expect(await readTank({ ...link, tank: "", inches: 6.5, frost: false }, NOW, db)).toMatchObject(
      { ok: false, reason: "That tank holds no straws now." },
    );
  });

  it("files a reading under the tank the straws are in, and his rows show it is owed", async () => {
    await straws();
    const before = await simpleView(PROPERTY, NOW, db);
    expect(before.tanks).toMatchObject([{ key: "", name: "Semen tank" }]);
    expect(before.tanks[0]?.level).toBeUndefined();
    // Never read: owed, and it is one of the rows his notices are about.
    expect(before.due).toMatchObject([{ tank: true, urgent: false }]);

    const outcome = await readTank(
      { ...link, tank: "", inches: 6.5, frost: false, readBy: "Dad" },
      NOW,
      db,
    );

    expect(outcome.ok).toBe(true);
    const [reading] = await repositoryFor<TankReading>(db, "tankReadings").list({
      propertyId: PROPERTY,
    });
    expect(reading).toMatchObject({ inches: 6.5, frost: false, source: "hand", readBy: "Dad" });
    const after = await simpleView(PROPERTY, NOW, db);
    expect(after.tanks[0]).toMatchObject({ level: "6.5 in", readOn: NOW });
    expect(after.due).toEqual([]);
  });

  it("raises frost as an urgent row, and refuses a depth no dipstick reads", async () => {
    await straws();
    expect(await readTank({ ...link, tank: "", inches: 80, frost: false }, NOW, db)).toMatchObject({
      ok: false,
      reason: "That is deeper than a semen tank. Enter the depth in inches",
    });
    expect(
      await readTank({ ...link, tank: "gold", inches: 6, frost: false }, NOW, db),
    ).toMatchObject({ ok: false });

    await db.insert(tankReadings).values({
      ...base,
      id: "01ARZ3NDEKTSV4RRFFQ69G5FT9",
      readOn: new Date("2026-12-10T18:00:00Z"),
      inches: 7,
      frost: true,
      source: "hand",
    } as never);

    const view = await simpleView(PROPERTY, NOW, db);
    expect(view.tanks[0]?.alert).toBe("frost");
    expect(view.due.some((item) => item.urgent && item.tank)).toBe(true);
  });
});

describe("what must not be sold", () => {
  it("lists an animal on the place that is inside a withdrawal, by the name the herd uses", async () => {
    await repositoryFor<Animal>(db, "animals").save({
      ...base,
      id: COW,
      species: "cattle",
      sex: "female",
      dobIsEstimate: false,
      status: "active",
      ownership: "own",
      safetyLevel: 1,
      photoKeys: [],
      name: "Juniper",
      tagNumber: "14",
    } as Animal);
    await repositoryFor<HealthRecord>(db, "healthRecords").save({
      ...base,
      id: "01ARZ3NDEKTSV4RRFFQ69G5FH1" as Ulid,
      animalId: COW,
      type: "treatment",
      product: "Example drug",
      date: new Date("2026-12-08T18:00:00Z"),
      withdrawalDays: 21,
    } as HealthRecord);

    const { holds } = await simpleView(PROPERTY, NOW, db);

    expect(holds).toHaveLength(1);
    expect(holds[0]).toMatchObject({ animalId: COW, product: "Example drug" });
    expect(holds[0]?.label).toContain("Juniper");
    expect(holds[0]!.clearsOn.getTime()).toBeGreaterThan(NOW.getTime());
  });
});

describe("the house list", () => {
  beforeEach(async () => {
    await repositoryFor<ChoreTemplate>(db, "choreTemplates").save({
      ...base,
      id: TEMPLATE,
      title: "Shut the coop",
      recurrence: "daily",
      recurrenceDays: [],
      timeOfDay: "evening",
      active: true,
    } as ChoreTemplate);
  });

  // A minute apart: an Undo is a later write, and the merge keeps the later one.
  const LATER = new Date(NOW.getTime() + 60_000);
  const tick = (id: string, done = true, at: Date = NOW) =>
    tickSitterChore({ ...link, actorId: HAND, id, done }, at, db);

  it("is closed, to read and to tick, when nobody is away", async () => {
    await away("2026-12-20T18:00:00Z", "2026-12-23T18:00:00Z");

    const view = await simpleView(PROPERTY, NOW, db);
    expect(view.sitter).toBeUndefined();
    expect(await tick(`occurrence:${TEMPLATE}:2026-12-11`)).toMatchObject({
      ok: false,
      reason: "Nobody is away today, so the house list is closed. It opens the day a trip starts.",
    });
    expect(await repositoryFor<Task>(db, "tasks").list({ propertyId: PROPERTY })).toEqual([]);
  });

  it("shows today's list while somebody is away, and a tick lands as the sitter's would", async () => {
    await away("2026-12-10T18:00:00Z", "2026-12-13T18:00:00Z");

    const { sitter } = await simpleView(PROPERTY, NOW, db);
    expect(sitter).toMatchObject({ away: "The family" });
    expect(sitter?.chores).toMatchObject([
      { title: "Shut the coop", slot: "evening", done: false },
    ]);

    const chore = sitter!.chores[0]!;
    expect(await tick(chore.id)).toEqual({ ok: true });

    const [task] = await repositoryFor<Task>(db, "tasks").list({ propertyId: PROPERTY });
    expect(task).toMatchObject({ templateId: TEMPLATE, completedBy: HAND });
    const again = await simpleView(PROPERTY, NOW, db);
    expect(again.sitter?.chores).toMatchObject([{ title: "Shut the coop", done: true }]);

    // The id he ticked with still names the chore, so Undo finds it.
    expect(await tick(chore.id, false, LATER)).toEqual({ ok: true });
    expect((await simpleView(PROPERTY, LATER, db)).sitter?.chores[0]?.done).toBe(false);
  });

  it("counts the last day of the trip as away, by the farm's calendar", async () => {
    // Back on the 11th: 9 am on the farm is still the day they return.
    await away("2026-12-08T18:00:00Z", "2026-12-11T06:00:00Z");
    expect((await simpleView(PROPERTY, NOW, db)).sitter).toBeDefined();
  });

  it("refuses a job that is not on today's list", async () => {
    await away("2026-12-10T18:00:00Z", "2026-12-13T18:00:00Z");
    expect(await tick("occurrence:01ARZ3NDEKTSV4RRFFQ69G5FZZ:2026-12-11")).toMatchObject({
      ok: false,
      reason: "That job is not on today's list.",
    });
  });
});

describe("taking a count or a reading back (decision 99)", () => {
  const LATER = new Date(NOW.getTime() + 9 * 60_000);
  const TOO_LATE = new Date(NOW.getTime() + 11 * 60_000);
  const id = (outcome: { ok: boolean; id?: Ulid }) => outcome.id as Ulid;

  // The store stamps a new row with its own clock, and a reading is timed from that stamp.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("takes back a count this view wrote, and the shelf reads what it did before", async () => {
    const counted = await countFeed({ ...link, feedTypeId: HAY, quantity: 12 }, NOW, db);

    expect(await takeBackCount({ ...link, id: id(counted) }, LATER, db)).toMatchObject({
      ok: true,
    });
    expect(await counts()).toEqual([]);
    expect((await simpleView(PROPERTY, LATER, db)).feed).toMatchObject([{ onHand: 20 }]);
    // A second tap on Undo is the same answer, not an error.
    expect(await takeBackCount({ ...link, id: id(counted) }, LATER, db)).toMatchObject({
      ok: true,
    });
  });

  it("leaves a count alone after ten minutes, and one this view did not write", async () => {
    const counted = await countFeed({ ...link, feedTypeId: HAY, quantity: 12 }, NOW, db);
    expect(await takeBackCount({ ...link, id: id(counted) }, TOO_LATE, db)).toMatchObject({
      ok: false,
      reason: "That count can only be changed on the Feed screen now.",
    });

    // Fed out on the Feed screen a minute ago: not his to take back.
    const fed = "01ARZ3NDEKTSV4RRFFQ69G5FN1" as Ulid;
    await repositoryFor<FeedConsumption>(db, "feedConsumption").save({
      ...base,
      id: fed,
      feedTypeId: HAY,
      quantity: 2,
      kind: "extra",
      usedOn: NOW,
    } as FeedConsumption);
    expect((await takeBackCount({ ...link, id: fed }, LATER, db)).ok).toBe(false);
    // Nor another farm's link.
    expect(
      (await takeBackCount({ ...link, propertyId: OTHER, id: id(counted) }, LATER, db)).ok,
    ).toBe(false);
    expect(await counts()).toHaveLength(2);
  });

  it("takes back a reading made by hand, and the tank is owed again", async () => {
    await db.insert(semenInventory).values({
      ...base,
      id: "01ARZ3NDEKTSV4RRFFQ69G5FS1",
      sireName: "Ridgeline",
      strawsOnHand: 12,
      canister: "2",
    } as never);
    const read = await readTank({ ...link, tank: "", inches: 6.5, frost: false }, NOW, db);

    expect((await takeBackReading({ ...link, id: id(read) }, TOO_LATE, db)).ok).toBe(false);
    expect((await takeBackReading({ ...link, id: id(read) }, LATER, db)).ok).toBe(true);

    const after = await simpleView(PROPERTY, LATER, db);
    expect(after.tanks[0]?.level).toBeUndefined();
    expect(after.due).toMatchObject([{ tank: true }]);
  });

  it("measures those minutes from when a reading was typed, not the time it says", async () => {
    // Typed on the tank screen half an hour ago, for noon today: three hours ahead.
    const typed = {
      ...base,
      id: "01ARZ3NDEKTSV4RRFFQ69G5FR1" as Ulid,
      createdAt: new Date(NOW.getTime() - 30 * 60_000),
      updatedAt: new Date(NOW.getTime() - 30 * 60_000),
      readOn: new Date(NOW.getTime() + 3 * 3_600_000),
      inches: 7,
      frost: false,
      source: "hand",
    } as TankReading;
    await repositoryFor<TankReading>(db, "tankReadings").save(typed);

    expect(await takeBackReading({ ...link, id: typed.id }, NOW, db)).toEqual({
      ok: false,
      reason: "That reading can only be changed on the tank screen now.",
    });
    expect(
      (await repositoryFor<TankReading>(db, "tankReadings").findById(typed.id))?.deletedAt,
    ).toBeUndefined();
  });
});
