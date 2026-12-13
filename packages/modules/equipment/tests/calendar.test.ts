import { describe, expect, it } from "vitest";

import { projectEvents, type Ulid } from "@galaxy-farm/core";

import { equipmentCalendarEntries } from "../src/domain/calendar.js";
import type {
  Equipment,
  MaintenanceLog,
  MaintenanceRule,
  MeterReading,
} from "../src/domain/equipment.js";

/**
 * The fleet's half of the unified calendar (spec §6, §5.6).
 *
 * §6 asks for "maintenance due (hours/miles/date)" and only the last of those
 * is a date. The tests below pin down what that means on a calendar: a months
 * rule lands on its date, a meter rule lands on the reading that carried it
 * past its interval, and a meter rule that has not got there yet lands
 * nowhere — because a row placed at "now" would move every time the page
 * redrew.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const AT = new Date("2026-08-11T12:00:00Z");
const base = { propertyId: id(0), createdAt: AT, updatedAt: AT };

const tractor = (over: Partial<Equipment> = {}): Equipment => ({
  ...base,
  id: id(1),
  name: "Kubota M6",
  category: "vehicle",
  status: "in_service",
  photoKeys: [],
  ...over,
});

const rule = (over: Partial<MaintenanceRule> = {}): MaintenanceRule => ({
  ...base,
  id: id(2),
  equipmentId: id(1),
  task: "Oil and filter",
  everyMonths: 6,
  active: true,
  ...over,
});

const log = (over: Partial<MaintenanceLog> = {}): MaintenanceLog => ({
  ...base,
  id: id(3),
  equipmentId: id(1),
  ruleId: id(2),
  task: "Oil and filter",
  performedOn: new Date("2026-03-01T00:00:00Z"),
  ...over,
});

const reading = (over: Partial<MeterReading> = {}): MeterReading => ({
  ...base,
  id: id(4),
  equipmentId: id(1),
  kind: "hours",
  value: 260,
  readOn: new Date("2026-08-05T00:00:00Z"),
  ...over,
});

describe("equipmentCalendarEntries", () => {
  it("dates a months rule from the last service", () => {
    const entries = equipmentCalendarEntries({
      equipment: [tractor()],
      rules: [rule()],
      logs: [log()],
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]?.title).toBe("Kubota M6 — Oil and filter");
    // 1 March plus six 30.4375-day months, rounded — 183 days.
    expect(entries[0]?.at).toEqual(new Date("2026-08-31T00:00:00Z"));
  });

  it("is idempotent and moves the row when the service date is corrected", () => {
    const before = equipmentCalendarEntries({ rules: [rule()], logs: [log()] });
    expect(equipmentCalendarEntries({ rules: [rule()], logs: [log()] })).toEqual(before);

    const after = equipmentCalendarEntries({
      rules: [rule()],
      logs: [log({ performedOn: new Date("2026-03-08T00:00:00Z") })],
    });

    expect(after[0]?.id).toBe(before[0]?.id);
    expect((after[0] as { at: Date }).at.getTime() - (before[0] as { at: Date }).at.getTime()).toBe(
      7 * 86_400_000,
    );
  });

  it("puts an overdue meter rule on the day the meter said so", () => {
    const entries = equipmentCalendarEntries({
      equipment: [tractor()],
      rules: [rule({ everyMonths: undefined, everyHours: 250 })],
      logs: [],
      readings: [reading()],
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]?.at).toEqual(new Date("2026-08-05T00:00:00Z"));
    expect(entries[0]?.detail).toBe("every 250 hours");
  });

  it("leaves a meter rule that has not come due off the calendar", () => {
    const entries = equipmentCalendarEntries({
      rules: [rule({ everyMonths: undefined, everyHours: 250 })],
      readings: [reading({ value: 180 })],
    });

    expect(entries).toEqual([]);
  });

  it("keeps the months date while the hours have not come up", () => {
    // The date is the trigger that names a day ahead of time. The service was
    // at 200 hours and the meter reads 260, so the 100 hours are not up yet.
    const entries = equipmentCalendarEntries({
      rules: [rule({ everyHours: 100 })],
      logs: [log({ hours: 200 })],
      readings: [reading()],
    });

    expect(entries[0]?.at).toEqual(new Date("2026-08-31T00:00:00Z"));
    expect(entries[0]?.detail).toBe("every 100 hours · every 6 months");
  });

  it("moves to the reading day once the hours are over, though a months date exists", () => {
    // EQUIP-R7. Serviced at 150 hours, read at 260 on August 5: 10 hours over.
    // The months date is August 31, and an overdue engine cannot wait for it.
    const entries = equipmentCalendarEntries({
      rules: [rule({ everyHours: 100 })],
      logs: [log({ hours: 150 })],
      readings: [reading()],
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]?.at).toEqual(new Date("2026-08-05T00:00:00Z"));
  });

  it("stays on the months date when that is the earlier of the two", () => {
    const entries = equipmentCalendarEntries({
      rules: [rule({ everyHours: 100, everyMonths: 3 })],
      logs: [log({ hours: 150 })],
      readings: [reading()],
    });

    // March 1 plus three months is May 31, well before the August reading.
    expect(entries[0]?.at).toEqual(new Date("2026-05-31T00:00:00Z"));
  });

  it("does not call a service with the hours left blank overdue", () => {
    // EQUIP-R6. Read at 240 in February, serviced in March with no hours
    // typed, read at 260 in August: 20 hours into a 100-hour interval.
    const entries = equipmentCalendarEntries({
      rules: [rule({ everyMonths: undefined, everyHours: 100 })],
      logs: [log()],
      readings: [
        reading({ id: id(5), value: 240, readOn: new Date("2026-02-20T00:00:00Z") }),
        reading(),
      ],
    });

    expect(entries).toEqual([]);
  });

  it("keeps the day a meter rule came due when the meter is read again", () => {
    const first = reading();
    const again = reading({ id: id(5), value: 300, readOn: new Date("2026-08-20T00:00:00Z") });
    const entries = equipmentCalendarEntries({
      rules: [rule({ everyMonths: undefined, everyHours: 250 })],
      readings: [again, first],
    });

    expect(entries[0]?.at).toEqual(new Date("2026-08-05T00:00:00Z"));
  });

  it("puts registration and insurance on the day each runs out", () => {
    // EQUIP-R13.
    const entries = equipmentCalendarEntries({
      equipment: [
        tractor({
          registrationExpiresOn: new Date("2027-03-31T12:00:00Z"),
          insuranceExpiresOn: new Date("2027-01-15T12:00:00Z"),
        }),
      ],
    });

    expect(entries.map((entry) => [entry.kind, entry.title, entry.at.toISOString()])).toEqual([
      ["paper_expiry", "Kubota M6 — registration runs out", "2027-03-31T12:00:00.000Z"],
      ["paper_expiry", "Kubota M6 — insurance runs out", "2027-01-15T12:00:00.000Z"],
    ]);
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(2);
  });

  it("drops the papers of a machine that is sold", () => {
    const entries = equipmentCalendarEntries({
      equipment: [
        tractor({ status: "sold", registrationExpiresOn: new Date("2027-03-31T12:00:00Z") }),
      ],
    });

    expect(entries).toEqual([]);
  });

  it("stops asking for oil once a machine is sold", () => {
    const entries = equipmentCalendarEntries({
      equipment: [tractor({ status: "sold" })],
      rules: [rule()],
      logs: [log()],
    });

    expect(entries).toEqual([]);
  });

  it("ignores a rule somebody has switched off", () => {
    expect(equipmentCalendarEntries({ rules: [rule({ active: false })], logs: [log()] })).toEqual(
      [],
    );
  });

  it("merges into the kernel's calendar under the equipment filter", () => {
    const entries = equipmentCalendarEntries({ rules: [rule()], logs: [log()] });
    const august = projectEvents(
      { manual: [], projected: entries },
      { from: new Date("2026-08-01T00:00:00Z"), to: new Date("2026-09-01T00:00:00Z") },
      ["equipment"],
    );

    expect(august).toHaveLength(1);
  });
});
