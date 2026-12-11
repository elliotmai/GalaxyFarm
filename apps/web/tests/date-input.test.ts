import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  formatDay,
  fromDateInput,
  reviveStoredDate,
  todayInput,
  toDateInput,
  utcDayInput,
} from "../lib/date-input.js";

/**
 * The day typed is the day stored (spec §4.2).
 *
 * Asserted on the *local* parts rather than against a fixed instant, because
 * the answer depends on where the runner is and the whole point is that it
 * does not matter: whatever the zone, `2026-02-14` is the 14th at midday, and
 * the 14th is what `toLocaleDateString` will say.
 */

describe("fromDateInput", () => {
  it("reads a field as midday local on the day it names", () => {
    const bred = fromDateInput("2026-02-14") as Date;

    expect(bred.getFullYear()).toBe(2026);
    expect(bred.getMonth()).toBe(1);
    expect(bred.getDate()).toBe(14);
    // Midday, so the day survives both daylight-saving changes and every zone.
    expect(bred.getHours()).toBe(12);
  });

  it("is the day the app will show — which a bare new Date is not", () => {
    // The reported bug, as an assertion. `new Date("2026-02-14")` is midnight
    // UTC; anywhere west of Greenwich that renders as the 13th.
    const bred = fromDateInput("2026-02-14") as Date;
    expect(bred.toLocaleDateString("en-GB")).toBe("14/02/2026");
  });

  it("has nothing to say about an empty or broken field", () => {
    expect(fromDateInput("")).toBeUndefined();
    expect(fromDateInput("   ")).toBeUndefined();
    // An Invalid Date would sail on into every projection downstream and come
    // out as a blank cell rather than as an error.
    expect(fromDateInput("not a date")).toBeUndefined();
  });
});

describe("toDateInput", () => {
  it("round-trips a day through the field and back", () => {
    expect(toDateInput(fromDateInput("2026-02-14"))).toBe("2026-02-14");
    expect(toDateInput(fromDateInput("2026-12-31"))).toBe("2026-12-31");
    expect(toDateInput(fromDateInput("2027-01-01"))).toBe("2027-01-01");
  });

  it("uses the local day, not the UTC one", () => {
    // Late evening local on the 14th is already the 15th in UTC east of here
    // and the 14th is still the answer: `toISOString().slice(0, 10)` is what
    // gets this wrong in the opposite direction.
    const lateEvening = new Date(2026, 1, 14, 23, 30);
    expect(toDateInput(lateEvening)).toBe("2026-02-14");
  });

  it("says nothing about nothing", () => {
    expect(toDateInput(undefined)).toBe("");
    expect(toDateInput(new Date("nonsense"))).toBe("");
  });
});

describe("todayInput", () => {
  it("opens a field on the day it is, locally", () => {
    const at = new Date(2026, 7, 20, 22, 15);
    expect(todayInput(at)).toBe("2026-08-20");
  });
});

describe("reviveStoredDate", () => {
  const original = process.env["TZ"];

  beforeEach(() => {
    // Chicago is UTC-5/-6: the zone where midnight UTC is the evening before.
    process.env["TZ"] = "America/Chicago";
  });

  afterEach(() => {
    if (original === undefined) delete process.env["TZ"];
    else process.env["TZ"] = original;
  });

  it("reads a date-only value as the day it names in a western zone", () => {
    const sold = reviveStoredDate("2026-02-14");

    expect(sold.getDate()).toBe(14);
    expect(sold.toLocaleDateString("en-US")).toBe("2/14/2026");
    // The explicit-zone reading agrees with the local one, so the answer
    // does not depend on which zone the runner happens to be in.
    expect(sold.toLocaleDateString("en-US", { timeZone: "America/Chicago" })).toBe("2/14/2026");
  });

  it("is not the midnight-UTC instant a bare new Date would give", () => {
    const bare = new Date("2026-02-14");
    // Proves the TZ override is live in this process, so the assertions above
    // are testing a western zone and not UTC.
    expect(bare.getDate()).toBe(13);
    expect(bare.toLocaleDateString("en-US", { timeZone: "America/Chicago" })).toBe("2/13/2026");
    expect(reviveStoredDate("2026-02-14").getTime()).not.toBe(bare.getTime());
  });

  it("leaves a timestamp as the instant it names", () => {
    const stamp = "2026-02-14T03:30:00.000Z";
    expect(reviveStoredDate(stamp).getTime()).toBe(new Date(stamp).getTime());
  });

  it("gives an Invalid Date for something that is not a date", () => {
    expect(Number.isNaN(reviveStoredDate("not a date").getTime())).toBe(true);
  });
});

/**
 * Date-only values across timezones. Each case runs in a zone where the bare
 * `new Date("YYYY-MM-DD")` reading lands on the wrong day, and the guard fails
 * loudly if the TZ switch did not take (Windows runners sometimes ignore it).
 */
describe.each(["America/Chicago", "Pacific/Auckland"])("date-only values in %s", (zone) => {
  const original = process.env["TZ"];

  beforeEach(() => {
    process.env["TZ"] = zone;
    expect(new Date(2026, 0, 1).getTimezoneOffset()).not.toBe(0);
  });

  afterEach(() => {
    if (original === undefined) delete process.env["TZ"];
    else process.env["TZ"] = original;
  });

  it("reads a registry calendar day as the same day in UTC", () => {
    // The catalog sends a birth day as its UTC-midnight instant. The UTC day is
    // the day, whatever the viewer's zone.
    expect(utcDayInput("2001-03-04T00:00:00.000Z")).toBe("2001-03-04");
    expect(utcDayInput(new Date("2001-03-04T00:00:00.000Z"))).toBe("2001-03-04");
  });

  it("has nothing to say about a value that is not a date", () => {
    expect(utcDayInput("not a date")).toBe("");
  });

  it("reads a typed day as that calendar day, not the one before or after", () => {
    const bred = reviveStoredDate("2026-02-14");
    expect(bred.getDate()).toBe(14);
    expect(bred.getMonth()).toBe(1);
  });
});

describe("formatDay", () => {
  it("says a day in words without ever reading it as an instant", () => {
    expect(formatDay("2026-12-10")).toBe("Dec 10, 2026");
    expect(formatDay("2026-01-01")).toBe("Jan 1, 2026");
    expect(formatDay("2026-12-10", { year: false })).toBe("Dec 10");
  });

  it("reads the day off a longer stamp, and hands back anything that is not a day", () => {
    expect(formatDay("2026-12-10T00:00:00.000Z")).toBe("Dec 10, 2026");
    expect(formatDay("soon")).toBe("soon");
    expect(formatDay("2026-13-01")).toBe("2026-13-01");
  });
});
