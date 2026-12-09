import { describe, expect, it } from "vitest";

import type { FeedingPlan, Ulid } from "@galaxy-farm/core";

import type { FeedType } from "../src/domain/feed-type.js";
import { herdDemand } from "../src/domain/allocation.js";
import {
  haySpec,
  isHayFeed,
  poundsPerBale,
  projectHay,
  unplannedAnimals,
} from "../src/domain/hay.js";
import type { FeedConsumption, FeedPurchase } from "../src/domain/inventory.js";

/**
 * Hay (spec §5.3): how long the bales last.
 *
 * The projection has to agree with the run-out date the feed screen already
 * shows, use the same demand, and say so out loud when it cannot count:
 * a bale with no weight, or an animal no plan feeds.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const AT = new Date("2026-12-01T12:00:00Z");
const base = { propertyId: id(0), createdAt: AT, updatedAt: AT };

const ROUND = id(1);
const ALFALFA = id(2);
const SQUARE = id(3);
const COW_A = id(10);
const COW_B = id(11);
const COW_C = id(12);
const PLAN = id(20);

function feed(overrides: Partial<FeedType> & Pick<FeedType, "id" | "unit">): FeedType {
  return {
    ...base,
    name: "Hay",
    category: "hay",
    reorderLeadDays: 7,
    reorderThreshold: undefined,
    estWeightLbPerUnit: undefined,
    active: true,
    ...overrides,
  };
}

const roundHay = feed({
  id: ROUND,
  unit: "round_bale",
  name: "Round bale hay",
  estWeightLbPerUnit: 1000,
});
const alfalfa = feed({
  id: ALFALFA,
  unit: "round_bale",
  name: "Alfalfa round",
  hayKind: "alfalfa",
  estWeightLbPerUnit: 900,
});
const squareHay = feed({
  id: SQUARE,
  unit: "square_bale",
  name: "Square hay",
  estWeightLbPerUnit: 60,
});

let serial = 100;

/** A load bought today, so no planned eating has happened since it came in. */
function purchase(
  feedTypeId: Ulid,
  quantity: number,
  extra: Partial<FeedPurchase> = {},
): FeedPurchase {
  serial += 1;
  return {
    id: id(serial),
    ...base,
    feedTypeId,
    quantity,
    purchasedOn: AT,
    ...extra,
  } as FeedPurchase;
}

/** A cattle plan that gives each animal `bales` of one hay feed, once a day. */
function plan(animalIds: Ulid[], feedTypeId: Ulid, bales: number): FeedingPlan {
  return {
    id: PLAN,
    ...base,
    name: "Herd hay",
    species: "cattle",
    animalIds,
    flockIds: [],
    portion: "each",
    lines: [
      {
        feedTypeId,
        amount: { amount: bales, unit: "round_bale" },
        frequency: "once_daily",
        timeOfDay: "morning",
      },
    ],
    active: true,
  } as unknown as FeedingPlan;
}

const animals = [COW_A, COW_B].map((cowId) => ({ id: cowId }));

function run(
  feeds: FeedType[],
  purchases: FeedPurchase[],
  consumption: FeedConsumption[],
  plans: FeedingPlan[],
  scope = animals,
) {
  const demand = herdDemand({ plans, feeds, animals: scope });
  return projectHay({
    feeds,
    purchases,
    consumption,
    demandPerDay: demand.perDay,
    plans,
    animals: scope,
    now: AT,
  });
}

describe("hay feeds", () => {
  it("recognises bales of a hay category and nothing else", () => {
    expect(isHayFeed(roundHay)).toBe(true);
    expect(isHayFeed(squareHay)).toBe(true);
    expect(isHayFeed({ ...roundHay, category: "grain" })).toBe(false);
    expect(isHayFeed({ ...roundHay, unit: "bag" })).toBe(false);
  });

  it("reads the kind and shape the bale screen shows", () => {
    expect(haySpec(roundHay)).toEqual({ kind: "hay", shape: "round" });
    expect(haySpec(alfalfa)).toEqual({ kind: "alfalfa", shape: "round" });
    expect(haySpec(squareHay)).toEqual({ kind: "hay", shape: "square" });
  });
});

describe("pounds per bale", () => {
  it("uses the average weight of the loads that were weighed", () => {
    const loads = [
      purchase(ROUND, 10, { weightLbPerUnit: 1200 }),
      purchase(ROUND, 10, { weightLbPerUnit: 1000 }),
      purchase(ROUND, 5),
    ];
    expect(poundsPerBale(roundHay, loads)).toBe(1100);
  });

  it("falls back to the feed's estimate, and to nothing when there is none", () => {
    expect(poundsPerBale(roundHay, [])).toBe(1000);
    expect(poundsPerBale({ ...roundHay, estWeightLbPerUnit: undefined }, [])).toBeUndefined();
  });
});

describe("projectHay", () => {
  it("adds bales across hay kinds in pounds and says how many days are left", () => {
    // 20 round bales of 1,000 lb and 10 alfalfa of 900 lb: 29,000 lb on hand.
    // Each of two cows is given 0.025 bales a day of round hay: 0.05 bales,
    // 50 lb, a day across the herd. Alfalfa is not fed, so it does not count down.
    const purchases = [purchase(ROUND, 20), purchase(ALFALFA, 10)];
    const plans = [
      plan(
        animals.map((a) => a.id),
        ROUND,
        0.025,
      ),
    ];
    const result = run([roundHay, alfalfa], purchases, [], plans);

    expect(result.lines.map((line) => line.kind).sort()).toEqual(["alfalfa", "hay"]);
    expect(result.poundsOnHand).toBe(20 * 1000 + 10 * 900);
    // Demand is on round hay only: 0.05 bales a day at 1,000 lb each.
    expect(result.poundsPerDay).toBeCloseTo(50, 6);
    expect(result.daysLeft).toBe(Math.floor(29000 / 50));
    expect(result.unweighed).toEqual([]);
  });

  it("refuses to give a total when a bale has no weight, and names it", () => {
    const bare = feed({ id: SQUARE, unit: "square_bale", name: "Square hay" });
    const result = run([roundHay, bare], [purchase(ROUND, 5), purchase(SQUARE, 40)], [], []);
    expect(result.poundsOnHand).toBeUndefined();
    expect(result.daysLeft).toBeUndefined();
    expect(result.unweighed).toEqual([SQUARE]);
  });

  it("applies a recount: the count replaces what was bought before it", () => {
    const count: FeedConsumption = {
      id: id(200),
      ...base,
      feedTypeId: ROUND,
      quantity: 3,
      kind: "correction",
      usedOn: new Date("2026-11-30T12:00:00Z"),
    } as FeedConsumption;
    const bought = purchase(ROUND, 20, { purchasedOn: new Date("2026-11-01T12:00:00Z") });
    const result = run([roundHay], [bought], [count], []);
    expect(result.lines[0]?.bales).toBe(3);
    expect(result.poundsOnHand).toBe(3000);
  });

  it("uses a weighed load's own weight over the feed's estimate", () => {
    const result = run([roundHay], [purchase(ROUND, 4, { weightLbPerUnit: 1300 })], [], []);
    expect(result.poundsOnHand).toBe(4 * 1300);
  });

  it("is low when the hay runs out inside the supplier's lead time", () => {
    // 2 bales of 1,000 lb, eaten at 0.5 bales a day across two cows: 4 days,
    // and the supplier takes 7 days, so the order is already late.
    const plans = [
      plan(
        animals.map((a) => a.id),
        ROUND,
        0.25,
      ),
    ];
    const result = run([roundHay], [purchase(ROUND, 2)], [], plans);
    expect(result.daysLeft).toBe(4);
    expect(result.low).toBe(true);
  });

  it("is not low with plenty on hand", () => {
    const plans = [
      plan(
        animals.map((a) => a.id),
        ROUND,
        0.025,
      ),
    ];
    const result = run([roundHay], [purchase(ROUND, 100)], [], plans);
    expect(result.low).toBe(false);
  });

  it("reports animals on the place that no plan feeds hay to", () => {
    const scope = [...animals, { id: COW_C }];
    const plans = [
      plan(
        animals.map((a) => a.id),
        ROUND,
        0.025,
      ),
    ];
    const result = run([roundHay], [purchase(ROUND, 50)], [], plans, scope);
    expect(result.unplanned).toEqual([COW_C]);
  });

  it("has no demand and so no run-out date when no plan eats hay", () => {
    const result = run([roundHay], [purchase(ROUND, 10)], [], []);
    expect(result.daysLeft).toBeUndefined();
    expect(result.runsOutOn).toBeUndefined();
    expect(result.low).toBe(false);
  });

  it("ignores inactive hay feeds and non-hay feeds", () => {
    const result = run(
      [roundHay, { ...alfalfa, active: false }, { ...roundHay, id: id(9), category: "grain" }],
      [purchase(ROUND, 10), purchase(ALFALFA, 10)],
      [],
      [],
    );
    expect(result.lines.map((line) => line.feedTypeId)).toEqual([ROUND]);
  });
});

describe("unplannedAnimals", () => {
  it("lists those no active plan feeds", () => {
    const plans = [plan([COW_A], ROUND, 1)];
    expect(unplannedAnimals([{ id: COW_A }, { id: COW_B }], plans)).toEqual([COW_B]);
  });
});

describe("hay with no feeding plan", () => {
  const DAY = 86_400_000;
  const usedOn = (daysAgo: number, quantity: number): FeedConsumption =>
    ({
      id: id(300 + daysAgo),
      ...base,
      feedTypeId: ROUND,
      quantity,
      kind: "extra",
      usedOn: new Date(AT.getTime() - daysAgo * DAY),
    }) as FeedConsumption;

  it("learns a daily rate from past Used entries and says so", () => {
    // Ten bales in the shed, and 4 bales logged as used over the last 4 days: one bale a day.
    const result = run([roundHay], [purchase(ROUND, 10)], [usedOn(4, 2), usedOn(1, 2)], []);
    const [line] = result.lines;
    expect(line?.dailyBasis).toBe("past-use");
    expect(line?.balesPerDay).toBeCloseTo(1, 6);
    // 10 bought, 4 used: 6 bales left, at one a day.
    expect(line?.bales).toBe(6);
    expect(line?.projection.runsOutOn?.getTime()).toBe(AT.getTime() + 6 * DAY);
    expect(result.balesDaysLeft).toBe(6);
  });

  it("does not learn a rate when a plan feeds the hay, even with no animals on the place", () => {
    const result = run([roundHay], [purchase(ROUND, 10)], [usedOn(2, 3)], [plan([], ROUND, 1)], []);
    expect(result.lines[0]?.dailyBasis).toBe("plan");
    expect(result.lines[0]?.balesPerDay).toBe(0);
  });

  it("has no basis and no run-out date when nothing is logged and no plan feeds it", () => {
    const result = run([roundHay], [purchase(ROUND, 10)], [], []);
    expect(result.lines[0]?.dailyBasis).toBe("none");
    expect(result.lines[0]?.projection.runsOutOn).toBeUndefined();
    expect(result.balesDaysLeft).toBeUndefined();
  });

  it("is low, with no weights at all, when the learned rate runs out inside the lead time", () => {
    // Five bales in, one used yesterday: four left at one a day, four days of cover.
    const bare = feed({ id: SQUARE, unit: "square_bale", name: "Square hay" });
    const result = run(
      [bare],
      [purchase(SQUARE, 5)],
      [{ ...usedOn(1, 1), feedTypeId: SQUARE, id: id(350) }],
      [],
    );
    expect(result.poundsOnHand).toBeUndefined();
    expect(result.low).toBe(true);
    expect(result.balesDaysLeft).toBe(4);
  });

  it("is low when a bale feed is inside a week of running out, as the Feed shed says", () => {
    // Twenty bales, eight used yesterday: twelve left at eight a day, about one day of cover.
    const result = run([roundHay], [purchase(ROUND, 20)], [usedOn(1, 8)], []);
    expect(result.low).toBe(true);
  });
});
