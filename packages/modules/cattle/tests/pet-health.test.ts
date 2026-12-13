import { describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import { cattleCalendarEntries } from "../src/domain/calendar.js";
import {
  boosterGiven,
  healthRecordSchema,
  nextDose,
  type HealthRecord,
} from "../src/domain/health-record.js";

/**
 * Build step 13 (PETS-R9, R10, R16): what a worming dose is against, the
 * heartworm test on an exam, and a gone animal's next dose leaving Today.
 * Made-up names throughout.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const AT = new Date("2026-08-11T12:00:00Z");
const DUE = new Date("2026-09-01T12:00:00Z");

const record = (over: Partial<HealthRecord> = {}): HealthRecord => ({
  id: id(1),
  propertyId: id(0),
  createdAt: AT,
  updatedAt: AT,
  animalId: id(2),
  type: "deworming",
  date: new Date("2026-08-01T12:00:00Z"),
  product: "Test Chew",
  boosterDueOn: DUE,
  ...over,
});

describe("what a worming dose is against", () => {
  it("is answered only by a later dose against the same thing", () => {
    const heartworm = record({ parasite: "heartworm", product: undefined });
    const flea = record({
      id: id(3),
      parasite: "flea_tick",
      product: undefined,
      date: new Date("2026-08-30T12:00:00Z"),
    });
    expect(boosterGiven(heartworm, [heartworm, flea])).toBe(false);

    const next = record({
      id: id(4),
      parasite: "heartworm",
      product: undefined,
      date: new Date("2026-08-30T12:00:00Z"),
    });
    expect(boosterGiven(heartworm, [heartworm, flea, next])).toBe(true);
  });

  it("is carried on to the next dose", () => {
    expect(nextDose(record({ parasite: "heartworm" }), DUE).parasite).toBe("heartworm");
  });

  it("belongs on a worming dose only, and the heartworm test on an exam only", () => {
    expect(healthRecordSchema.safeParse(record({ parasite: "heartworm" })).success).toBe(true);
    expect(
      healthRecordSchema.safeParse(record({ type: "vaccination", parasite: "heartworm" })).success,
    ).toBe(false);
    expect(
      healthRecordSchema.safeParse(
        record({ type: "exam", product: undefined, heartwormTest: "negative" }),
      ).success,
    ).toBe(true);
    expect(healthRecordSchema.safeParse(record({ heartwormTest: "negative" })).success).toBe(false);
  });
});

describe("a gone animal's next dose", () => {
  const rows = (status: "active" | "retired" | "sold" | "deceased" | undefined) =>
    cattleCalendarEntries({
      animals: [{ id: id(2), name: "Test Dog", ...(status === undefined ? {} : { status }) }],
      health: [record()],
    }).filter((entry) => entry.kind === "booster_due");

  it("stays off Today once the animal has died", () => {
    expect(rows("active")).toHaveLength(1);
    expect(rows("deceased")).toHaveLength(0);
    expect(rows("sold")).toHaveLength(0);
  });

  it("keeps a retired animal's, who is still here and still cared for", () => {
    expect(rows("retired")).toHaveLength(1);
  });

  it("still shows when the caller does not say the status", () => {
    expect(rows(undefined)).toHaveLength(1);
  });
});
