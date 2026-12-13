import { describe, expect, it } from "vitest";

import type { FeedingPlan, Ulid } from "@galaxy-farm/core";
import type { FeedConsumption, FeedPurchase, FeedType } from "@galaxy-farm/module-feed";

import { feedShelf, shelfAmount, shelfDays, shelfUnit } from "../lib/feed-shelf.js";
import { savedView, viewCookieValue } from "../lib/view-setting.js";

/**
 * The feed shelf (design requirements 2026-12-10, build step 1b): one line a
 * feed, the same on the old hand's page and in the barn's feed room.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const HAY = "01ARZ3NDEKTSV4RRFFQ69G5FF1" as Ulid;
const CUBES = "01ARZ3NDEKTSV4RRFFQ69G5FF2" as Ulid;
const COW = "01ARZ3NDEKTSV4RRFFQ69G5FC1" as Ulid;
const NOW = new Date("2026-12-11T15:00:00Z");
const base = { propertyId: PROPERTY, createdAt: NOW, updatedAt: NOW };
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

const feed = (id: Ulid, over: Partial<FeedType> = {}): FeedType =>
  ({
    ...base,
    id,
    name: "Round bales",
    category: "hay",
    unit: "round_bale",
    reorderLeadDays: 7,
    active: true,
    ...over,
  }) as FeedType;

const bought = (feedTypeId: Ulid, quantity: number, on: Date, n = 1): FeedPurchase =>
  ({
    ...base,
    id: `01ARZ3NDEKTSV4RRFFQ69G5B${String(n).padStart(2, "0")}`,
    feedTypeId,
    quantity,
    purchasedOn: on,
    createdAt: on,
  }) as FeedPurchase;

const counted = (feedTypeId: Ulid, quantity: number, on: Date, n = 1): FeedConsumption =>
  ({
    ...base,
    id: `01ARZ3NDEKTSV4RRFFQ69G5K${String(n).padStart(2, "0")}`,
    feedTypeId,
    quantity,
    kind: "correction",
    usedOn: on,
    createdAt: on,
  }) as FeedConsumption;

/** A bag of cubes a day to one cow. */
const cubesPlan = (): FeedingPlan =>
  ({
    ...base,
    id: "01ARZ3NDEKTSV4RRFFQ69G5FL1" as Ulid,
    name: "Cows",
    species: "cattle",
    active: true,
    animalIds: [COW],
    flockIds: [],
    portion: "total",
    lines: [
      {
        feedTypeId: CUBES,
        amount: { amount: 1, unit: "bag" },
        frequency: "once_daily",
        timeOfDay: "morning",
      },
    ],
  }) as unknown as FeedingPlan;

const empty = {
  purchases: [],
  consumption: [],
  plans: [] as FeedingPlan[],
  animals: [],
  flocks: [],
  flockAdjustments: [],
  now: NOW,
};

describe("what is on the shelf", () => {
  it("starts from the last count and adds what came in after it", () => {
    const [line] = feedShelf({
      ...empty,
      feeds: [feed(HAY)],
      purchases: [bought(HAY, 20, daysAgo(30), 1), bought(HAY, 5, daysAgo(1), 2)],
      consumption: [counted(HAY, 8, daysAgo(3))],
    });

    expect(line).toMatchObject({ feedTypeId: HAY, onHand: 13, overUsed: false });
    expect(line?.countedOn).toEqual(daysAgo(3));
  });

  it("leaves out a feed that is switched off or deleted, and a deleted count", () => {
    const lines = feedShelf({
      ...empty,
      feeds: [
        feed(HAY),
        feed(CUBES, { name: "Range cubes", active: false }),
        feed("01ARZ3NDEKTSV4RRFFQ69G5FF3" as Ulid, { name: "Gone", deletedAt: NOW }),
      ],
      purchases: [bought(HAY, 20, daysAgo(30))],
      consumption: [{ ...counted(HAY, 2, daysAgo(3)), deletedAt: NOW }],
    });

    expect(lines.map((line) => line.name)).toEqual(["Round bales"]);
    expect(lines[0]?.onHand).toBe(20);
    expect(lines[0]?.countedOn).toBeUndefined();
  });

  it("never shows less than none, and says the books went under", () => {
    const [line] = feedShelf({
      ...empty,
      feeds: [feed(HAY)],
      consumption: [{ ...counted(HAY, 4, daysAgo(2)), kind: "extra" } as FeedConsumption],
    });

    expect(line).toMatchObject({ onHand: 0, overUsed: true, low: true });
    expect(shelfDays(line!)).toBe("None left");
  });

  const ALFALFA = "01ARZ3NDEKTSV4RRFFQ69G5FF3" as Ulid;

  it("counts the days from what the plans feed, and puts what is low first", () => {
    const plan = cubesPlan();
    const lines = feedShelf({
      ...empty,
      feeds: [feed(HAY), feed(CUBES, { name: "Range cubes", category: "pellets", unit: "bag" })],
      // Five bought two days back, a bag a day fed since: three are left.
      purchases: [bought(HAY, 40, daysAgo(2), 1), bought(CUBES, 5, daysAgo(2), 2)],
      plans: [plan],
      animals: [{ id: COW, status: "active" }],
    });

    // Three bags at a bag a day: inside the week, so it leads the list.
    expect(lines.map((line) => line.name)).toEqual(["Range cubes", "Round bales"]);
    expect(lines[0]).toMatchObject({ onHand: 3, daysLeft: 3, low: true });
    expect(shelfDays(lines[0]!)).toBe("About 3 days left");
    // Nothing is eating the hay, so there are no days to say.
    expect(lines[1]).toMatchObject({ onHand: 40, low: false });
    expect(shelfDays(lines[1]!)).toBeUndefined();
  });

  it("leads with what is low or out, then the soonest to run out, then the name", () => {
    const lines = feedShelf({
      ...empty,
      feeds: [
        feed(HAY),
        // Under its reorder line with nothing eating it: low, with no days to say.
        feed(ALFALFA, { name: "Alfalfa", unit: "square_bale", reorderThreshold: 50 }),
        feed(CUBES, { name: "Range cubes", category: "pellets", unit: "bag" }),
        feed("01ARZ3NDEKTSV4RRFFQ69G5FF4" as Ulid, { name: "Mineral", unit: "bag" }),
        feed("01ARZ3NDEKTSV4RRFFQ69G5FF5" as Ulid, { name: "Salt", unit: "block" }),
      ],
      purchases: [
        bought(HAY, 40, NOW, 1),
        bought(ALFALFA, 30, NOW, 2),
        // Twenty days of cubes: not low, but the only one with days.
        bought(CUBES, 20, NOW, 3),
        bought("01ARZ3NDEKTSV4RRFFQ69G5FF4" as Ulid, 2, NOW, 4),
      ],
      plans: [cubesPlan()],
      animals: [{ id: COW, status: "active" }],
    });

    expect(lines.map((line) => line.name)).toEqual([
      // Low or out first, by name between themselves: nothing was ever bought of the salt.
      "Alfalfa",
      "Salt",
      // Then the one that is being eaten, then the rest by name.
      "Range cubes",
      "Mineral",
      "Round bales",
    ]);
    expect(lines[1]).toMatchObject({ onHand: 0, low: false });
  });

  it("feeds only what is on the place: no sold cow, no plan or flock switched off", () => {
    const shelf = (over: Partial<Parameters<typeof feedShelf>[0]>) =>
      feedShelf({
        ...empty,
        feeds: [feed(CUBES, { name: "Range cubes", category: "pellets", unit: "bag" })],
        purchases: [bought(CUBES, 3, NOW, 1)],
        plans: [cubesPlan()],
        animals: [{ id: COW, status: "active" }],
        ...over,
      })[0];

    expect(shelf({})).toMatchObject({ daysLeft: 3 });
    expect(shelf({ animals: [{ id: COW, status: "sold" }] })?.daysLeft).toBeUndefined();
    expect(shelf({ plans: [{ ...cubesPlan(), active: false }] })?.daysLeft).toBeUndefined();
    expect(shelf({ plans: [{ ...cubesPlan(), deletedAt: NOW }] })?.daysLeft).toBeUndefined();
  });
});

describe("how the shelf is said", () => {
  it("says nothing and a part in the plural, and never rounds a scrap to nothing", () => {
    expect(shelfAmount({ onHand: 0, unit: "bag" })).toBe("0 bags");
    expect(shelfAmount({ onHand: 0.5, unit: "round_bale" })).toBe("0.5 round bales");
    expect(shelfAmount({ onHand: 0.04, unit: "bag" })).toBe("0.1 bags");
    expect(shelfAmount({ onHand: 0, unit: "each" })).toBe("0");
    expect(shelfAmount({ onHand: 0, unit: "lb" })).toBe("0 lb");
  });

  it("says the amount the way the shed does", () => {
    expect(shelfAmount({ onHand: 12, unit: "round_bale" })).toBe("12 round bales");
    expect(shelfAmount({ onHand: 1, unit: "bag" })).toBe("1 bag");
    expect(shelfAmount({ onHand: 40.26, unit: "lb" })).toBe("40.3 lb");
    expect(shelfAmount({ onHand: 6, unit: "each" })).toBe("6");
  });

  it("names what a count is counted in", () => {
    expect(shelfUnit("round_bale")).toBe("round bales");
    expect(shelfUnit("lb")).toBe("lb");
    expect(shelfUnit("each")).toBe("");
  });

  it("says today when it runs out today", () => {
    expect(shelfDays({ onHand: 2, daysLeft: 0 })).toBe("Runs out today");
    expect(shelfDays({ onHand: 2, daysLeft: 1 })).toBe("About 1 day left");
  });
});

describe("the saved Simple or Full setting", () => {
  const ME = "01ARZ3NDEKTSV4RRFFQ69G5FU1";
  const OTHER = "01ARZ3NDEKTSV4RRFFQ69G5FU2";

  it("is Full until this person chose Simple on this device", () => {
    expect(savedView(undefined, ME)).toBe("full");
    expect(savedView(viewCookieValue("full", ME), ME)).toBe("full");
    expect(savedView(viewCookieValue("simple", ME), ME)).toBe("simple");
  });

  it("does not hand one person's choice to the next sign-in on a shared tablet", () => {
    expect(savedView(viewCookieValue("simple", OTHER), ME)).toBe("full");
    expect(savedView("simple", ME)).toBe("full");
  });
});
