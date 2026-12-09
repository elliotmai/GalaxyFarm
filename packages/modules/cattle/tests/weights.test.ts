import { describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import { largeWeightDrop, weightBefore, type WeightRecord } from "../src/domain/weight-record.js";

/** Weight entry checks (spec §5.2): a large drop is confirmed before it is saved. */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const AT = new Date("2026-11-01T12:00:00Z");

const weight = (over: Partial<WeightRecord>): WeightRecord => ({
  id: id(1),
  propertyId: id(0),
  createdAt: AT,
  updatedAt: AT,
  animalId: id(5),
  date: new Date("2026-11-01T12:00:00Z"),
  weightLb: 800,
  context: "other",
  ...over,
});

describe("weightBefore", () => {
  it("finds the latest record for the animal on or before the date", () => {
    const records = [
      weight({ id: id(1), date: new Date("2026-10-01T12:00:00Z"), weightLb: 780 }),
      weight({ id: id(2), date: new Date("2026-10-20T12:00:00Z"), weightLb: 800 }),
      weight({ id: id(3), date: new Date("2026-11-10T12:00:00Z"), weightLb: 900 }),
    ];
    expect(weightBefore(records, id(5), new Date("2026-11-01T12:00:00Z"))?.weightLb).toBe(800);
  });

  it("ignores another animal's weights", () => {
    const records = [weight({ animalId: id(6), weightLb: 1200 })];
    expect(weightBefore(records, id(5), AT)).toBeUndefined();
  });

  it("leaves out the record being edited", () => {
    const records = [weight({ id: id(2), weightLb: 800 }), weight({ id: id(3), weightLb: 300 })];
    expect(weightBefore(records, id(5), AT, id(3))?.id).toBe(id(2));
  });
});

describe("largeWeightDrop", () => {
  it("is quiet for a normal change, up or down", () => {
    expect(largeWeightDrop({ weightLb: 800 }, 790)).toBeUndefined();
    expect(largeWeightDrop({ weightLb: 800 }, 900)).toBeUndefined();
  });

  it("is quiet at exactly a fifth, and flags anything more", () => {
    expect(largeWeightDrop({ weightLb: 800 }, 640)).toBeUndefined();
    expect(largeWeightDrop({ weightLb: 800 }, 639)).toEqual({ share: (800 - 639) / 800 });
  });

  it("flags the case from the test run: 800 lb then 300 lb the same day", () => {
    const drop = largeWeightDrop({ weightLb: 800 }, 300);
    expect(drop?.share).toBeCloseTo(0.625);
  });

  it("has nothing to compare against for a first weight", () => {
    expect(largeWeightDrop(undefined, 300)).toBeUndefined();
  });
});
