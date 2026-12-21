import { describe, expect, it } from "vitest";

import {
  feedingChoreId,
  type Animal,
  type FeedingPlan,
  type FeedingPlanLine,
  type Task,
  type Ulid,
  type Zone,
} from "@galaxy-farm/core";
import type { FeedType } from "@galaxy-farm/module-feed";

import { feedRoomDay } from "../lib/feed-room.js";

/**
 * The feed room board's arithmetic (Eli, 2026-12-01).
 *
 * What matters at the bins: the scoop list adds every pen's share, an "each"
 * amount is multiplied by the head actually on the place, and a pen ticked
 * anywhere reads as fed here, because the tick is the same feeding chore.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const SHOW_PEN = "01ARZ3NDEKTSV4RRFFQ69G5FZ1" as Ulid;
const COW_LOT = "01ARZ3NDEKTSV4RRFFQ69G5FZ2" as Ulid;
const MIX = "01ARZ3NDEKTSV4RRFFQ69G5FF1" as Ulid;
const CUBES = "01ARZ3NDEKTSV4RRFFQ69G5FF2" as Ulid;
const DATE = new Date("2026-12-02T07:00:00");

const ZONES = [
  { id: SHOW_PEN, name: "Show pen" },
  { id: COW_LOT, name: "Cow lot" },
] as unknown as Zone[];
const FEEDS = [
  { id: MIX, name: "Show mix" },
  { id: CUBES, name: "Range cubes" },
] as unknown as FeedType[];

const ids = (prefix: string, count: number): Ulid[] =>
  Array.from({ length: count }, (_, index) => `01ARZ3NDEKTSV4RRFFQ69G5${prefix}${index}` as Ulid);
const SHOW = ids("SA", 3);
const COWS = ids("CA", 4);
const SOLD = "01ARZ3NDEKTSV4RRFFQ69G5SX9" as Ulid;

const ANIMALS = [
  ...[...SHOW, ...COWS].map((id) => ({ id, status: "active" })),
  { id: SOLD, status: "sold" },
] as unknown as Animal[];

const line = (fields: Partial<FeedingPlanLine>): FeedingPlanLine => ({
  feedTypeId: MIX,
  amount: { amount: 8, unit: "lb" },
  frequency: "twice_daily",
  timeOfDay: "morning",
  ...fields,
});

let counter = 0;
function plan(fields: Partial<FeedingPlan>): FeedingPlan {
  counter += 1;
  return {
    id: `01ARZ3NDEKTSV4RRFFQ69G5FQ${counter}` as Ulid,
    propertyId: PROPERTY,
    createdAt: DATE,
    updatedAt: DATE,
    name: `Plan ${counter}`,
    species: "cattle",
    animalIds: [],
    flockIds: [],
    portion: "each",
    lines: [],
    active: true,
    ...fields,
  } as FeedingPlan;
}

const showCalves = plan({
  name: "Show heifers",
  animalIds: [...SHOW, SOLD],
  placeZoneId: SHOW_PEN,
  lines: [line({ receptacle: "pan" }), line({ timeOfDay: "evening", receptacle: "pan" })],
});
const cows = plan({
  name: "Cows and pairs",
  animalIds: COWS,
  portion: "total",
  placeZoneId: COW_LOT,
  lines: [line({ feedTypeId: CUBES, amount: { amount: 20, unit: "lb" }, frequency: "once_daily" })],
});

describe("feedRoomDay", () => {
  const day = (tasks: Task[] = []) =>
    feedRoomDay({
      plans: [showCalves, cows],
      zones: ZONES,
      feeds: FEEDS,
      animals: ANIMALS,
      tasks,
      date: DATE,
    });

  it("puts the parts of the day in the order they are worked", () => {
    expect(day().map((time) => time.label)).toEqual(["Morning", "Evening"]);
  });

  it("multiplies an each amount by the head still on the place", () => {
    const morning = day()[0];
    const show = morning?.stops.find((stop) => stop.where === "Show pen");
    expect(show?.groups[0]).toMatchObject({ name: "Show heifers", head: 3 });
    expect(show?.groups[0]?.lines[0]).toMatchObject({
      scoop: "8 lb Show mix",
      forWhom: "each, 3 head: 24 lb in all",
      into: "in the feed pan",
    });
  });

  it("counts cats as cats, never as head (audit E9)", () => {
    const CATS = ids("KA", 2);
    const barnCats = plan({
      name: "Barn cats",
      species: "cat",
      animalIds: CATS,
      placeZoneId: SHOW_PEN,
      lines: [line({ amount: { amount: 1, unit: "scoop" }, frequency: "once_daily" })],
    });
    const times = feedRoomDay({
      plans: [barnCats],
      zones: ZONES,
      feeds: FEEDS,
      animals: CATS.map((id) => ({ id, status: "active", species: "cat" })) as unknown as Animal[],
      tasks: [],
      date: DATE,
    });

    const group = times[0]?.stops[0]?.groups[0];
    expect(group).toMatchObject({ name: "Barn cats", head: 2, noun: "cats" });
    expect(group?.lines[0]?.forWhom).toMatch(/^each, 2 cats: /);
  });

  it("reads a shared amount as between them, not each", () => {
    const lot = day()[0]?.stops.find((stop) => stop.where === "Cow lot");
    expect(lot?.groups[0]?.lines[0]).toMatchObject({
      scoop: "20 lb Range cubes",
      forWhom: "between 4",
    });
  });

  it("adds the scoop list across pens, feed by feed", () => {
    expect(day()[0]?.totals).toEqual([
      { feed: "Range cubes", amount: "20 lb" },
      { feed: "Show mix", amount: "24 lb" },
    ]);
    expect(day()[1]?.totals).toEqual([{ feed: "Show mix", amount: "24 lb" }]);
  });

  it("shows a pen ticked anywhere as fed, under the chore's own id", () => {
    const id = feedingChoreId(
      { place: { kind: "zone", zoneId: COW_LOT }, timeOfDay: "morning" },
      DATE,
    );
    const ticked = {
      id: "01ARZ3NDEKTSV4RRFFQ69G5TK1",
      sourceKey: id,
      completedAt: DATE,
    } as unknown as Task;
    const lot = day([ticked])[0]?.stops.find((stop) => stop.where === "Cow lot");
    expect(lot).toMatchObject({ id, done: true });
    expect(lot?.task?.id).toBe("01ARZ3NDEKTSV4RRFFQ69G5TK1");
  });

  it("has nothing to show when no plan is active", () => {
    expect(
      feedRoomDay({
        plans: [{ ...cows, active: false }],
        zones: ZONES,
        feeds: FEEDS,
        animals: ANIMALS,
        tasks: [],
        date: DATE,
      }),
    ).toEqual([]);
  });
});
