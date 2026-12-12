import { describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";
import type { HealthRecord } from "@galaxy-farm/module-cattle";

import { toCsv } from "@/lib/csv";
import { treatmentColumns } from "@/lib/treatment-export";

/**
 * The treatment sheet (CATTLE-R26): one row per treatment, with the lot, the
 * dose and the day she clears worked out from the same rule the screens use.
 */

const COW = "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid;

const record = (over: Partial<HealthRecord> = {}): HealthRecord =>
  ({
    id: "01ARZ3NDEKTSV4RRFFQ69G5H01" as Ulid,
    propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    animalId: COW,
    type: "treatment",
    date: new Date("2026-08-01T12:00:00Z"),
    product: "Draxxin",
    lotNumber: "A1234",
    dose: { amount: 6, unit: "ml" },
    route: "subcutaneous",
    administeredBy: "Sam",
    withdrawalDays: 18,
    ...over,
  }) as HealthRecord;

describe("the treatment sheet", () => {
  const columns = treatmentColumns(() => "Daisy");

  it("carries the lot, the dose and the day she clears", () => {
    const [header, row] = toCsv(columns, [record()]).split("\r\n");

    expect(header).toBe(
      "Animal,Date,Type,Product,Lot,Dose,Dose unit,Route,Given by,Withdrawal days,Clear on,Booster due,Cost,Notes",
    );
    expect(row).toBe(
      "Daisy,2026-08-01,treatment,Draxxin,A1234,6,ml,subcutaneous,Sam,18,2026-08-19,,,",
    );
  });

  it("keeps a note with a comma and a quote in one cell, and the cost as a plain number", () => {
    const [, row] = toCsv(columns, [
      record({ cost: { cents: 4_250 }, notes: 'Sore foot, "left hind"' }),
    ]).split("\r\n");

    expect(row).toBe(
      'Daisy,2026-08-01,treatment,Draxxin,A1234,6,ml,subcutaneous,Sam,18,2026-08-19,,42.50,"Sore foot, ""left hind"""',
    );
  });

  it("leaves the clearance blank when the product carries no withdrawal", () => {
    const [, row] = toCsv(columns, [
      record({ withdrawalDays: undefined, lotNumber: undefined, dose: undefined }),
    ]).split("\r\n");

    expect(row).toBe("Daisy,2026-08-01,treatment,Draxxin,,,,subcutaneous,Sam,,,,,");
  });
});
