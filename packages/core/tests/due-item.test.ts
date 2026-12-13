import { describe, expect, it } from "vitest";

import { projectedId, type CalendarEntry } from "../src/entities/calendar-event.js";
import { DUE_RULES, dueList, dueWhen } from "../src/entities/due-item.js";
import type { Ulid } from "../src/types/ids.js";

/**
 * The one due list (design requirements 2026-12-10, build step 1).
 *
 * The tests worth having are about the edges of the window: the day a row
 * joins, the day it leaves, which days a notice goes out, and that the server's
 * clock cannot move "today".
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
// Local noon, so the day is the same on any machine that runs this.
const day = (iso: string) => new Date(`${iso}T12:00:00`);
const NOW = day("2026-12-11");

const row = (kind: CalendarEntry["kind"], on: string, n = 1, title = "Row"): CalendarEntry => ({
  id: projectedId(kind, "things", id(n)),
  kind,
  module: "equipment",
  title,
  at: day(on),
  allDay: true,
  source: { entity: "things", id: id(n) },
});

describe("the due list", () => {
  it("leaves out kinds that are not reminders", () => {
    expect(
      dueList([row("chore", "2026-12-11"), row("planting_window", "2026-12-12")], NOW),
    ).toEqual([]);
  });

  it("takes a row the day it comes inside its window, and not the day before", () => {
    // Maintenance shows a week ahead.
    expect(dueList([row("maintenance_due", "2026-12-18")], NOW)).toHaveLength(1);
    expect(dueList([row("maintenance_due", "2026-12-19")], NOW)).toHaveLength(0);
  });

  it("counts whole days, whatever the hour", () => {
    const late = new Date("2026-12-11T23:30:00");
    const [item] = dueList([row("maintenance_due", "2026-12-12")], late);
    expect(item?.daysLeft).toBe(1);
  });

  it("keeps owed work on the list as late until it is done", () => {
    const [item] = dueList([row("maintenance_due", "2026-08-01")], NOW);
    expect(item).toMatchObject({ late: true, daysLeft: -132 });
  });

  it("drops a date that simply passes the morning after", () => {
    expect(dueList([row("withdrawal_end", "2026-12-11")], NOW)).toHaveLength(1);
    expect(dueList([row("withdrawal_end", "2026-12-10")], NOW)).toHaveLength(0);
  });

  it("lets a booster go after a week instead of nagging for good", () => {
    expect(dueList([row("booster_due", "2026-12-04")], NOW)).toHaveLength(1);
    expect(dueList([row("booster_due", "2026-12-03")], NOW)).toHaveLength(0);
  });

  it("sends a notice 14, 7 and 1 days before a withdrawal ends, and on the day", () => {
    const remindOn = (on: string) =>
      dueList([row("withdrawal_end", on)], NOW)[0]?.remindToday ?? false;
    expect(remindOn("2026-12-25")).toBe(true);
    expect(remindOn("2026-12-18")).toBe(true);
    expect(remindOn("2026-12-12")).toBe(true);
    expect(remindOn("2026-12-11")).toBe(true);
    expect(remindOn("2026-12-14")).toBe(false);
  });

  it("warns about registration and insurance 30 days ahead", () => {
    const [item] = dueList([row("paper_expiry", "2027-01-10")], NOW);
    expect(item).toMatchObject({ daysLeft: 30, remindToday: true, audience: ["owner"] });
  });

  it("puts an alert on top and never holds it for the morning list", () => {
    const items = dueList(
      [
        row("maintenance_due", "2026-12-11", 1, "Tractor"),
        row("tank_alert", "2026-12-09", 2, "Tank"),
      ],
      NOW,
    );
    expect(items.map((item) => item.title)).toEqual(["Tank", "Tractor"]);
    expect(items[0]).toMatchObject({ urgent: true, remindToday: false });
  });

  it("orders the rest soonest first", () => {
    const items = dueList(
      [
        row("maintenance_due", "2026-12-15", 1, "Later"),
        row("maintenance_due", "2026-12-01", 2, "Late"),
        row("tank_check", "2026-12-12", 3, "Soon"),
      ],
      NOW,
    );
    expect(items.map((item) => item.title)).toEqual(["Late", "Soon", "Later"]);
  });

  it("reads today off the farm's clock when one is given", () => {
    // 03:00 UTC on the 12th is still the evening of the 11th in Texas. A row
    // for the 12th is tomorrow there, not today.
    const utcNow = new Date("2026-12-12T03:00:00Z");
    const at = new Date("2026-12-12T18:00:00Z");
    const texas = (instant: Date) => new Date(instant.getTime() - 6 * 3_600_000);
    const utcFields = (instant: Date) =>
      new Date(
        instant.getUTCFullYear(),
        instant.getUTCMonth(),
        instant.getUTCDate(),
        instant.getUTCHours(),
      );
    const [item] = dueList([{ ...row("maintenance_due", "2026-12-12"), at }], utcNow, {
      wall: (instant) => utcFields(texas(instant)),
    });
    expect(item?.daysLeft).toBe(1);
  });

  it("gives every rule an audience", () => {
    for (const rule of Object.values(DUE_RULES)) expect(rule.audience.length).toBeGreaterThan(0);
  });
});

describe("how far off, in words", () => {
  it("says it the way a person would", () => {
    expect(dueWhen(0)).toBe("today");
    expect(dueWhen(1)).toBe("tomorrow");
    expect(dueWhen(6)).toBe("in 6 days");
    expect(dueWhen(-1)).toBe("1 day late");
    expect(dueWhen(-3)).toBe("3 days late");
  });
});
