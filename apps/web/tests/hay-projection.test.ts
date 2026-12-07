import { describe, expect, it } from "vitest";

import type { FeedType, HayProjection } from "@galaxy-farm/module-feed";
import type { Animal, FeedingPlan, Ulid } from "@galaxy-farm/core";

import { computeHay, hayStatus } from "@/lib/hay-projection";

/** The hay number Today and the feed screen both read (feed §5.3). */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const AT = new Date("2026-12-01T12:00:00Z");
const base = { propertyId: id(0), createdAt: AT, updatedAt: AT };
const HAY = id(1);
const COW = id(10);

const bale: FeedType = {
  ...base,
  id: HAY,
  name: "Round hay",
  category: "hay",
  unit: "round_bale",
  estWeightLbPerUnit: 1000,
  reorderLeadDays: 7,
  active: true,
};

const cowPlan = {
  ...base,
  id: id(20),
  name: "Herd",
  species: "cattle",
  animalIds: [COW],
  flockIds: [],
  portion: "each",
  lines: [
    {
      feedTypeId: HAY,
      amount: { amount: 1, unit: "round_bale" },
      frequency: "once_daily",
      timeOfDay: "morning",
    },
  ],
  active: true,
} as unknown as FeedingPlan;

const cow = { id: COW, status: "active" } as unknown as Animal;

describe("computeHay", () => {
  it("reads the ledger and the plans the way the feed screen does", () => {
    const projection = computeHay({
      feeds: [bale],
      purchases: [{ id: id(30), ...base, feedTypeId: HAY, quantity: 10, purchasedOn: AT } as never],
      consumption: [],
      plans: [cowPlan],
      animals: [cow],
      flocks: [],
      now: AT,
    });
    // One cow at one bale a day: ten days, 10,000 lb.
    expect(projection.poundsOnHand).toBe(10_000);
    expect(projection.daysLeft).toBe(10);
    expect(projection.unplanned).toEqual([]);
  });

  it("leaves out a cow that is not on the place", () => {
    const gone = { id: COW, status: "sold" } as unknown as Animal;
    const projection = computeHay({
      feeds: [bale],
      purchases: [{ id: id(31), ...base, feedTypeId: HAY, quantity: 10, purchasedOn: AT } as never],
      consumption: [],
      plans: [cowPlan],
      animals: [gone],
      flocks: [],
      now: AT,
    });
    expect(projection.daysLeft).toBeUndefined();
  });
});

describe("hayStatus", () => {
  const base: HayProjection = {
    lines: [],
    poundsOnHand: undefined,
    poundsPerDay: 0,
    daysLeft: undefined,
    runsOutOn: undefined,
    unweighed: [],
    unplanned: [],
    low: false,
  };

  it("says nothing is on file when there are no hay feeds", () => {
    expect(hayStatus(base).level).toBe("unknown");
  });

  it("says it cannot count when a bale has no weight", () => {
    expect(hayStatus({ ...base, lines: [{} as never], unweighed: [HAY] }).title).toBe(
      "Hay cannot be counted",
    );
  });

  it("names days left when it is low", () => {
    const status = hayStatus({
      ...base,
      lines: [{ bales: 2 } as never],
      poundsOnHand: 2000,
      daysLeft: 3,
      low: true,
    });
    expect(status).toMatchObject({ level: "low", title: "Hay runs out in 3 days" });
  });

  it("is fine when it is not low", () => {
    expect(
      hayStatus({ ...base, lines: [{ bales: 20 } as never], poundsOnHand: 20_000, daysLeft: 60 })
        .level,
    ).toBe("fine");
  });
});
