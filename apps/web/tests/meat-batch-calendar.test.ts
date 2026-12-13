import { describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";
import type { MeatBatch } from "@galaxy-farm/module-poultry";

import { projectedCalendarEntries } from "@/lib/calendar";
import { farmDueList } from "@/lib/due-list";

/**
 * A batch of meat birds' days are on the one calendar (POULTRY-R17), and only
 * there: they are not counted down on Today's due list, so no notice goes out
 * for them. Made-up batch only.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const NOW = new Date(2027, 4, 10, 9);
const day = (month: number, date: number) => new Date(2027, month - 1, date, 12);

const BROILERS: MeatBatch = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5F01" as Ulid,
  propertyId: PROPERTY,
  createdAt: day(1, 1),
  updatedAt: day(1, 1),
  name: "Spring broilers",
  ordered: 25,
  arrivedOn: day(4, 6),
  processOn: day(5, 14),
};

const EMPTY = {
  propertyId: PROPERTY,
  animals: [],
  breedings: [],
  calvings: [],
  protocols: [],
  health: [],
  meds: [],
  candidates: [],
  feeds: [],
  purchases: [],
  consumption: [],
  plans: [],
  assignments: [],
  equipment: [],
  maintenanceRules: [],
  maintenanceLogs: [],
  meterReadings: [],
  tasks: [],
  choreTemplates: [],
};

describe("a batch of meat birds on the calendar", () => {
  it("has a row for the chicks, the brooder and the processing day", () => {
    const entries = projectedCalendarEntries(
      { ...EMPTY, meatBatches: [BROILERS] },
      { from: new Date(2027, 3, 1), days: 61, now: NOW },
    );
    const rows = entries.filter((entry) => entry.source?.entity === "meatBatches");
    expect(rows.map((entry) => [entry.kind, entry.module, entry.title, entry.at])).toEqual([
      ["batch_day", "poultry", "Spring broilers: chicks arrive", day(4, 6)],
      ["batch_day", "poultry", "Spring broilers: out of the brooder", day(4, 20)],
      ["batch_day", "poultry", "Spring broilers: processing day", day(5, 14)],
    ]);
  });

  it("has none once the birds are back from the processor", () => {
    const entries = projectedCalendarEntries(
      { ...EMPTY, meatBatches: [{ ...BROILERS, processed: 24 }] },
      { from: new Date(2027, 3, 1), days: 61, now: NOW },
    );
    expect(entries.filter((entry) => entry.source?.entity === "meatBatches")).toEqual([]);
  });

  it("is not on the due list: four days before the processing day, on it, or after it", () => {
    for (const now of [NOW, new Date(2027, 4, 14, 9), new Date(2027, 4, 15, 9)]) {
      expect(farmDueList({ propertyId: PROPERTY, meatBatches: [BROILERS] }, now)).toEqual([]);
    }
  });
});
