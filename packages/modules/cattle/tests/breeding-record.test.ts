import { describe, expect, it } from "vitest";

import {
  awaitingCalving,
  calvingWindow,
  daysCarried,
  projectedDueDate,
  type BreedingRecord,
} from "../src/domain/breeding-record.js";

/** How far along she is — a count that stops when she calves (decision 46). */
describe("days carried", () => {
  const bred = {
    id: "01ARZ3NDEKTSV4RRFFQ69G5B01",
    damId: "01ARZ3NDEKTSV4RRFFQ69G5C01",
    date: new Date("2026-01-01T12:00:00Z"),
  } as unknown as Parameters<typeof daysCarried>[0];

  it("counts up while she carries, and stops at the calving", () => {
    expect(daysCarried(bred, [], new Date("2026-03-02T12:00:00Z"))).toBe(60);
    const calving = {
      damId: bred.damId,
      breedingRecordId: bred.id,
      date: new Date("2026-10-09T12:00:00Z"),
    };
    // A month after she calved, she still reads the day she calved at.
    expect(daysCarried(bred, [calving], new Date("2026-11-09T12:00:00Z"))).toBe(281);
  });

  it("has nothing to count once a preg check finds her open", () => {
    const open = { ...bred, pregCheck: { result: "open" } } as typeof bred;
    expect(daysCarried(open, [], new Date("2026-03-02T12:00:00Z"))).toBeUndefined();
  });
});

/** The farm's gestation setting reaches every projection, not only the default. */
describe("projections follow the farm's gestation setting", () => {
  const bred = {
    id: "01ARZ3NDEKTSV4RRFFQ69G5B02",
    damId: "01ARZ3NDEKTSV4RRFFQ69G5C02",
    date: new Date("2026-01-01T12:00:00Z"),
  } as unknown as BreedingRecord;

  it("projects the due date from the setting when the service has its own none", () => {
    const due = projectedDueDate(bred, 290);
    expect(due.toISOString().slice(0, 10)).toBe("2026-10-18");
  });

  it("keeps a service's own gestation over the setting", () => {
    const own = { ...bred, gestationDays: 280 } as typeof bred;
    expect(projectedDueDate(own, 290).toISOString().slice(0, 10)).toBe("2026-10-08");
  });

  it("moves the calving window with the setting", () => {
    const window = calvingWindow(bred, { defaultGestationDays: 290 });
    expect(window.from.toISOString().slice(0, 10)).toBe("2026-10-04");
    expect(window.to?.toISOString().slice(0, 10)).toBe("2026-11-02");
  });

  it("keeps a cow on the watch while the setting puts her window later", () => {
    const now = new Date("2026-10-30T12:00:00Z");
    expect(awaitingCalving([bred], [], now, { defaultGestationDays: 290 })).toHaveLength(1);
    expect(awaitingCalving([bred], [], now)).toHaveLength(0);
  });
});
