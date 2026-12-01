import { describe, expect, it } from "vitest";

import {
  BARN_STEP_KEYS,
  barnDayKey,
  barnStepsFor,
  daysOnProgramme,
  runningBill,
  seasonOn,
} from "../src/index.js";

/**
 * The GLXY barn day and the running bill (Eli, 2026-12-01).
 *
 * The routine is Eli's own words: what changes with the season, what the
 * weekend adds, a calf that cannot lead yet rinsed in the chute, and the
 * halter dragging for the first days.
 */

const keys = (steps: ReturnType<typeof barnStepsFor>) => steps.map((step) => step.key);
const labels = (steps: ReturnType<typeof barnStepsFor>) => steps.map((step) => step.label);

const START = new Date("2026-06-01T08:00:00");
const SUMMER_WEDNESDAY = new Date("2026-07-15T08:00:00");
const WINTER_TUESDAY = new Date("2026-12-01T08:00:00");
const WINTER_SATURDAY = new Date("2026-12-05T08:00:00");

describe("barnStepsFor", () => {
  it("reads summer as May through September", () => {
    expect(seasonOn(new Date("2026-05-01T12:00:00"))).toBe("summer");
    expect(seasonOn(new Date("2026-09-30T12:00:00"))).toBe("summer");
    expect(seasonOn(new Date("2026-10-01T12:00:00"))).toBe("winter");
  });

  it("runs a summer weekday: sprayed in, misters, tied wet, dinner inside", () => {
    const steps = barnStepsFor({ startDate: START }, SUMMER_WEDNESDAY);
    expect(labels(steps)).toEqual([
      "In to the barn, sprayed",
      "Breakfast inside",
      "Fans and misters on",
      "Washrack rinse",
      "Brush forward, tie wet under fans",
      "Tie in the barn",
      "Revive, brushed in",
      "Walk to the outside pen",
      "Dinner inside",
    ]);
  });

  it("runs a winter weekday: no spray, dried completely, dinner outside", () => {
    const steps = labels(barnStepsFor({ startDate: START }, WINTER_TUESDAY));
    expect(steps).toContain("In to the barn");
    expect(steps).toContain("Brush forward, dry completely");
    expect(steps).toContain("Dinner outside");
    expect(steps).not.toContain("Fans and misters on");
  });

  it("adds the weekend work on a Saturday", () => {
    expect(keys(barnStepsFor({ startDate: START }, WINTER_SATURDAY))).toEqual(
      expect.arrayContaining(["wash", "set_up", "trailer", "ring"]),
    );
    expect(keys(barnStepsFor({ startDate: START }, WINTER_TUESDAY))).not.toContain("wash");
  });

  it("rinses a calf that cannot lead yet in the chute", () => {
    const rinse = barnStepsFor({ startDate: START, walks: false }, WINTER_TUESDAY).find(
      (step) => step.key === "rinse",
    );
    expect(rinse?.label).toBe("Rinse in the chute");
  });

  it("puts the halter on the first day and checks it for the next two", () => {
    const first = barnStepsFor({ startDate: WINTER_TUESDAY }, WINTER_TUESDAY);
    expect(first[0]).toMatchObject({ key: "halter_drag", label: "Halter on" });
    const third = barnStepsFor({ startDate: WINTER_TUESDAY }, new Date("2026-12-03T08:00:00"));
    expect(third[0]?.label).toBe("Halter check");
    const fourth = barnStepsFor({ startDate: WINTER_TUESDAY }, new Date("2026-12-04T08:00:00"));
    expect(keys(fourth)).not.toContain("halter_drag");
  });

  it("only ever stores keys the board knows", () => {
    for (const date of [SUMMER_WEDNESDAY, WINTER_SATURDAY]) {
      for (const step of barnStepsFor({ startDate: date, walks: false }, date)) {
        expect(BARN_STEP_KEYS).toContain(step.key);
      }
    }
  });

  it("names a day the same way wherever it is read", () => {
    expect(barnDayKey(WINTER_TUESDAY)).toBe("2026-12-01");
  });
});

describe("runningBill", () => {
  it("counts the day they came and today, feed and service each per day", () => {
    const bill = runningBill(
      {
        startDate: new Date("2026-11-25T09:00:00"),
        dailyFeedRate: { cents: 600 },
        dailyServiceRate: { cents: 2500 },
      },
      new Date("2026-12-01T18:00:00"),
    );
    expect(bill).toEqual({
      days: 7,
      feed: { cents: 4200 },
      service: { cents: 17500 },
      total: { cents: 21700 },
      unpriced: false,
    });
  });

  it("stops counting the day the calf left", () => {
    expect(
      daysOnProgramme(
        { startDate: new Date("2026-11-01T09:00:00"), endedOn: new Date("2026-11-10T09:00:00") },
        new Date("2026-12-01T09:00:00"),
      ),
    ).toBe(10);
  });

  it("says when no rate has been set yet", () => {
    expect(runningBill({ startDate: WINTER_TUESDAY }, WINTER_TUESDAY).unpriced).toBe(true);
  });
});
