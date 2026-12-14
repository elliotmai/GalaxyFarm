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
    balesDaysLeft: undefined,
    runsOutOn: undefined,
    unweighed: [],
    unplanned: [],
    low: false,
  };

  it("says nothing is on file when there are no hay feeds", () => {
    expect(hayStatus(base).level).toBe("unknown");
  });

  it("counts bales, not pounds, when a bale has no weight, and still raises the row", () => {
    const status = hayStatus({
      ...base,
      lines: [{ bales: 4, dailyBasis: "plan" } as never],
      unweighed: [HAY],
      balesDaysLeft: 0,
      low: true,
    });
    expect(status).toMatchObject({
      level: "low",
      title: "Hay runs out today",
      line: "4 bales on hand",
    });
  });

  it("says the days come from past use when no plan feeds the hay", () => {
    const status = hayStatus({
      ...base,
      lines: [{ bales: 6, dailyBasis: "past-use" } as never],
      unweighed: [HAY],
      balesDaysLeft: 3,
      low: true,
    });
    expect(status).toMatchObject({ level: "low", title: "Hay runs out in 3 days" });
    expect(status.line).toContain("based on past use");
  });

  it("is out when no bales are left, even without weights", () => {
    expect(
      hayStatus({ ...base, lines: [{ bales: 0 } as never], unweighed: [HAY], low: true }).level,
    ).toBe("out");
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

  it("never shows negative hay, and says to count it when more was used than bought", () => {
    const status = hayStatus({
      ...base,
      lines: [{ bales: -2, dailyBasis: "plan" } as never],
      unweighed: [HAY],
      low: true,
    });
    expect(status).toMatchObject({
      level: "out",
      title: "Hay is out",
      line: "0 bales on hand",
      note: "Count it: more used than bought",
    });
  });

  it("asks for a count, not 'out', when one line is negative but hay is on hand", () => {
    const status = hayStatus({
      ...base,
      lines: [{ bales: -2 } as never, { bales: 58 } as never],
      poundsOnHand: 46_956,
      low: false,
    });
    expect(status).toMatchObject({
      level: "low",
      title: "Count the hay",
      note: "Count it: more used than bought",
    });
  });

  it("shows a negative pound count as none, with the same note", () => {
    const status = hayStatus({
      ...base,
      lines: [{ bales: 1 } as never],
      poundsOnHand: -100,
      daysLeft: 0,
      low: true,
    });
    expect(status.line).toBe("0 lb on hand");
    expect(status.note).toBe("Count it: more used than bought");
  });

  it("leaves the note out when the count is not negative", () => {
    expect(
      hayStatus({ ...base, lines: [{ bales: 20 } as never], poundsOnHand: 20_000 }).note,
    ).toBeUndefined();
  });

  it("is fine when it is not low", () => {
    expect(
      hayStatus({ ...base, lines: [{ bales: 20 } as never], poundsOnHand: 20_000, daysLeft: 60 })
        .level,
    ).toBe("fine");
  });
});
