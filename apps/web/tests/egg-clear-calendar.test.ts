import { describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";
import type { Flock } from "@galaxy-farm/module-poultry";

import { projectedCalendarEntries } from "@/lib/calendar";
import { farmDueList } from "@/lib/due-list";

/**
 * The day a flock's eggs clear is on the one calendar and the one due list
 * (X-R11; POULTRY-R12), as a cow's withdrawal is.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const NOW = new Date(2026, 11, 5, 9);

const HENS = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5F01" as Ulid,
  propertyId: PROPERTY,
  createdAt: new Date(2026, 0, 1),
  updatedAt: new Date(2026, 0, 1),
  name: "Hens",
  species: "chicken",
  openingCount: 12,
  active: true,
  medicines: [
    {
      id: "01ARZ3NDEKTSV4RRFFQ69G5M01" as Ulid,
      givenOn: new Date(2026, 11, 1, 12),
      product: "Wormer",
      eggWithdrawalDays: 14,
    },
  ],
} as Flock;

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

describe("the day the eggs clear", () => {
  it("is a row on the calendar, on the flock", () => {
    const entries = projectedCalendarEntries(
      { ...EMPTY, flocks: [HENS] },
      { from: new Date(2026, 11, 1), days: 31, now: NOW },
    );
    const row = entries.find((entry) => entry.source?.entity === "flocks");
    expect(row).toMatchObject({
      kind: "withdrawal_end",
      module: "poultry",
      title: "Hens: eggs clear of Wormer",
    });
    expect(row?.at).toEqual(new Date(2026, 11, 15, 12));
  });

  it("is on the due list while it is coming, and off it once the day has passed", () => {
    const due = farmDueList({ propertyId: PROPERTY, flocks: [HENS] }, NOW);
    expect(due.map((item) => [item.kind, item.title, item.daysLeft])).toEqual([
      ["withdrawal_end", "Hens: eggs clear of Wormer", 10],
    ]);

    expect(
      farmDueList({ propertyId: PROPERTY, flocks: [HENS] }, new Date(2026, 11, 20, 9)),
    ).toEqual([]);
  });

  it("shows nothing when the flocks were not loaded", () => {
    expect(farmDueList({ propertyId: PROPERTY }, NOW)).toEqual([]);
  });
});
