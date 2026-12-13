import { describe, expect, it } from "vitest";

import { DUE_RULES, dueList, type Ulid } from "@galaxy-farm/core";

import {
  countChange,
  flockAdjustmentSchema,
  flockSchema,
  headCountOn,
  headCountRefusal,
  headCountShortfall,
  lossesIn,
  totalBirdsOn,
  withBrooderReading,
  type Flock,
  type FlockAdjustment,
} from "../src/domain/flock.js";
import {
  brooderGuide,
  brooderGuideWords,
  feedSwitchCalendarEntries,
  suggestedLayerFeedOn,
} from "../src/domain/flock-start.js";

/** Flock basics (build step 12; POULTRY-R1, R5, R9, R10, R11). */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const AT = new Date("2027-03-01T12:00:00Z");
const base = { propertyId: id(0), createdAt: AT, updatedAt: AT };

const flock = (n: number, over: Partial<Flock> = {}): Flock => ({
  id: id(n),
  ...base,
  name: `Flock ${n}`,
  species: "chicken",
  openingCount: 10,
  active: true,
  ...over,
});

const entry = (n: number, over: Partial<FlockAdjustment>): FlockAdjustment => ({
  id: id(50 + n),
  ...base,
  flockId: id(1),
  reason: "died",
  quantity: 1,
  occurredOn: new Date("2027-03-05T12:00:00Z"),
  ...over,
});

describe("birds moved to another flock", () => {
  const big = flock(1);
  const pullets = flock(2, { openingCount: 6 });
  const move = entry(1, { reason: "moved", quantity: 4, toFlockId: id(2) });

  it("leave one flock and join the other", () => {
    const later = new Date("2027-03-10T12:00:00Z");
    expect(headCountOn(big, [move], later)).toBe(6);
    expect(headCountOn(pullets, [move], later)).toBe(10);
  });

  it("do not change the farm's total", () => {
    expect(totalBirdsOn([big, pullets], [move], new Date("2027-03-10T12:00:00Z"))).toBe(16);
  });

  it("count before the day they moved as where they were", () => {
    const before = new Date("2027-03-04T12:00:00Z");
    expect(headCountOn(pullets, [move], before)).toBe(6);
  });

  it("are not losses, and neither are processed birds", () => {
    const window = { from: new Date("2027-03-01"), to: new Date("2027-03-31") };
    const processed = entry(2, { reason: "processed", quantity: 2 });
    const died = entry(3, { reason: "died", quantity: 1 });
    const losses = lossesIn(id(1), [move, processed, died], window);
    expect([...losses.entries()]).toEqual([["died", 1]]);
  });

  it("are counted in by the flock that got them", () => {
    expect(countChange(id(2), move)).toBe(4);
    expect(countChange(id(1), move)).toBe(-4);
    expect(countChange(id(3), move)).toBe(0);
  });

  it("keep the flock they joined from going short", () => {
    const lostAfter = entry(4, {
      flockId: id(2),
      reason: "predator",
      quantity: 9,
      occurredOn: new Date("2027-03-08T12:00:00Z"),
    });
    expect(headCountShortfall(pullets, [move, lostAfter])).toBeUndefined();
    expect(headCountShortfall(pullets, [lostAfter])).toEqual({
      on: lostAfter.occurredOn,
      count: -3,
    });
  });

  it("cannot take more than the flock had", () => {
    const tooMany = { ...move, quantity: 11 };
    expect(headCountRefusal(big, [], tooMany)).toEqual({ available: 10 });
  });

  it("need the flock they went to, and not the one they left", () => {
    const parse = (over: Partial<FlockAdjustment>) =>
      flockAdjustmentSchema.safeParse({ ...move, ...over }).success;
    expect(parse({})).toBe(true);
    expect(parse({ toFlockId: undefined })).toBe(false);
    expect(parse({ toFlockId: id(1) })).toBe(false);
  });
});

describe("a flock's arrival", () => {
  it("takes its purpose, day, source and box count", () => {
    const parsed = flockSchema.safeParse(
      flock(1, {
        purpose: "laying",
        arrivedOn: new Date("2027-03-01T12:00:00Z"),
        source: "A hatchery",
        received: 26,
        deadOnArrival: 1,
      }),
    );
    expect(parsed.success).toBe(true);
  });

  it("refuses more dead on arrival than came in the box", () => {
    expect(flockSchema.safeParse(flock(1, { received: 2, deadOnArrival: 3 })).success).toBe(false);
  });
});

describe("the brooder guide", () => {
  const arrived = new Date("2027-03-01T12:00:00");

  it("is 92 to 95 °F in week one and about 5 °F less a week", () => {
    expect(brooderGuide(arrived, new Date("2027-03-03T08:00:00"))).toEqual({
      week: 1,
      low: 92,
      high: 95,
    });
    expect(brooderGuide(arrived, new Date("2027-03-08T08:00:00"))).toEqual({
      week: 2,
      low: 87,
      high: 90,
    });
    expect(brooderGuideWords({ week: 4, low: 77, high: 80 })).toBe(
      "Guide for week 4: about 77 to 80 °F",
    );
  });

  it("says nothing past week four, before arrival, or with no arrival day", () => {
    expect(brooderGuide(arrived, new Date("2027-03-29T08:00:00"))).toBeUndefined();
    expect(brooderGuide(arrived, new Date("2027-02-27T08:00:00"))).toBeUndefined();
    expect(brooderGuide(undefined, arrived)).toBeUndefined();
  });

  it("keeps readings newest first and refuses a thermometer misread", () => {
    const first = { id: id(70), takenOn: new Date("2027-03-02T12:00:00Z"), degreesF: 94 };
    const second = { id: id(71), takenOn: new Date("2027-03-03T12:00:00Z"), degreesF: 93 };
    expect(withBrooderReading([first], second).map((one) => one.id)).toEqual([id(71), id(70)]);
    expect(flockSchema.safeParse(flock(1, { brooderReadings: [first, second] })).success).toBe(
      true,
    );
    expect(
      flockSchema.safeParse(flock(1, { brooderReadings: [{ ...first, degreesF: 940 }] })).success,
    ).toBe(false);
  });
});

describe("the layer feed switch", () => {
  it("is offered about 18 weeks from arrival", () => {
    const on = suggestedLayerFeedOn(new Date("2027-03-01T12:00:00"));
    expect(on.getFullYear()).toBe(2027);
    expect(on.getMonth()).toBe(6);
    expect(on.getDate()).toBe(5);
  });

  it("is on the due list for the owner until it is done", () => {
    const set = flock(1, { layerFeedOn: new Date("2027-07-05T12:00:00") });
    const entries = feedSwitchCalendarEntries([set]);
    expect(entries).toHaveLength(1);
    const due = dueList(entries, new Date("2027-06-28T09:00:00"), { rules: DUE_RULES });
    expect(due).toHaveLength(1);
    expect(due[0]?.audience).toEqual(["owner"]);
    expect(due[0]?.remindToday).toBe(true);
  });

  it("leaves once switched, and for a flock switched off", () => {
    const done = flock(1, {
      layerFeedOn: new Date("2027-07-05T12:00:00"),
      layerFeedStartedOn: new Date("2027-07-02T12:00:00"),
    });
    const gone = flock(2, { layerFeedOn: new Date("2027-07-05T12:00:00"), active: false });
    expect(feedSwitchCalendarEntries([done, gone])).toEqual([]);
  });
});
