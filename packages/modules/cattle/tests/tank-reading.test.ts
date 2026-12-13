import { describe, expect, it } from "vitest";

import { DEFAULT_TANK_CHECK_DAYS, fromDollars, type Ulid } from "@galaxy-farm/core";

import type { SemenInventory } from "../src/domain/semen-inventory.js";
import {
  formatInches,
  semenTankEntries,
  tankKey,
  semenTankName,
  tankContents,
  tankReadingSchema,
  tankStates,
  type TankReading,
} from "../src/domain/tank-reading.js";

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const day = (iso: string) => new Date(`${iso}T12:00:00Z`);
const base = { propertyId: id(0), createdAt: day("2026-01-10"), updatedAt: day("2026-01-10") };

const straw = (over: Partial<SemenInventory> = {}): SemenInventory => ({
  id: id(60),
  ...base,
  sireName: "Ridgeline",
  strawsOnHand: 6,
  canister: "1",
  pricePerStraw: fromDollars(45),
  ...over,
});

const reading = (over: Partial<TankReading> = {}): TankReading => ({
  id: id(70),
  ...base,
  readOn: day("2026-09-01"),
  inches: 9,
  frost: false,
  source: "hand",
  ...over,
});

const RULE = { checkEveryDays: DEFAULT_TANK_CHECK_DAYS };

describe("a tank reading", () => {
  it("accepts a depth off the dipstick", () => {
    expect(tankReadingSchema.safeParse(reading()).success).toBe(true);
  });

  it("refuses a depth below zero or deeper than a tank, and says what to enter", () => {
    const below = tankReadingSchema.safeParse(reading({ inches: -1 }));
    const deep = tankReadingSchema.safeParse(reading({ inches: 61 }));
    expect(below.success).toBe(false);
    expect(deep.success).toBe(false);
    if (!deep.success) expect(deep.error.issues[0]?.message).toContain("inches");
  });
});

describe("naming the tank", () => {
  it("never reads as a water tank", () => {
    expect(semenTankName(undefined)).toBe("Semen tank");
    expect(semenTankName(" ")).toBe("Semen tank");
    expect(semenTankName("2")).toBe("Semen tank 2");
    expect(semenTankName("Shop")).toBe("Shop semen tank");
  });
});

describe("how each tank stands", () => {
  it("lists a tank only while it holds straws", () => {
    const states = tankStates([], [straw({ strawsOnHand: 0 })], RULE);
    expect(states).toEqual([]);
  });

  it("owes a never-read tank a reading since its first straws went in", () => {
    const [state] = tankStates(
      [],
      [
        straw({ createdAt: day("2026-03-01") }),
        straw({ id: id(61), sireName: "Tamarack", createdAt: day("2026-02-01"), canister: "2" }),
      ],
      RULE,
    );
    expect(state?.nextCheckOn).toEqual(day("2026-02-01"));
    expect(state?.alert).toBeUndefined();
    expect(state?.straws).toBe(12);
    expect(state?.sires).toBe(2);
    expect(state?.canisters).toEqual(["1", "2"]);
  });

  it("asks for the next reading a quarter after the last", () => {
    const [state] = tankStates([reading()], [straw()], RULE);
    expect(state?.nextCheckOn).toEqual(day("2026-12-01"));
  });

  it("uses the newest reading, and the one before it", () => {
    const [state] = tankStates(
      [
        reading({ id: id(71), readOn: day("2026-06-01"), inches: 10 }),
        reading({ id: id(72), readOn: day("2026-09-01"), inches: 8 }),
        reading({ id: id(73), readOn: day("2026-03-01"), inches: 11 }),
      ],
      [straw()],
      RULE,
    );
    expect(state?.latest?.id).toBe(id(72));
    expect(state?.previous?.id).toBe(id(71));
  });

  it("keeps two tanks apart however the name was typed", () => {
    const states = tankStates(
      [reading({ tank: "shop " })],
      [straw({ tank: "Shop" }), straw({ id: id(61), tank: "2" })],
      RULE,
    );
    expect(states.map((state) => state.name)).toEqual(["Semen tank 2", "Shop semen tank"]);
    expect(tankKey("Gold  Tank ")).toBe(tankKey("gold tank"));
    expect(states[1]?.latest?.id).toBe(id(70));
    expect(states[0]?.latest).toBeUndefined();
  });

  it("calls frost first, whatever the depth", () => {
    const [state] = tankStates([reading({ frost: true, inches: 12 })], [straw()], {
      ...RULE,
      minimumInches: 4,
    });
    expect(state?.alert).toBe("frost");
  });

  it("cannot call a tank low until the minimum is entered", () => {
    expect(tankStates([reading({ inches: 1 })], [straw()], RULE)[0]?.alert).toBeUndefined();
    expect(
      tankStates([reading({ inches: 3.5 })], [straw()], { ...RULE, minimumInches: 4 })[0]?.alert,
    ).toBe("low");
    expect(
      tankStates([reading({ inches: 4 })], [straw()], { ...RULE, minimumInches: 4 })[0]?.alert,
    ).toBeUndefined();
  });

  it("warns of a falling level only when it reaches the minimum before the next reading", () => {
    // 2 inches in 30 days: 5 inches above the minimum lasts 75 days, short of the 91 to the next check.
    const falling = tankStates(
      [
        reading({ id: id(71), readOn: day("2026-08-02"), inches: 11 }),
        reading({ id: id(72), readOn: day("2026-09-01"), inches: 9 }),
      ],
      [straw()],
      { ...RULE, minimumInches: 4 },
    )[0];
    expect(falling?.alert).toBe("falling");
    expect(falling?.minimumOn).toEqual(day("2026-11-15"));

    // Half the rate lasts 150 days, past the next check: no warning.
    const slow = tankStates(
      [
        reading({ id: id(71), readOn: day("2026-08-02"), inches: 10 }),
        reading({ id: id(72), readOn: day("2026-09-01"), inches: 9 }),
      ],
      [straw()],
      { ...RULE, minimumInches: 4 },
    )[0];
    expect(slow?.alert).toBeUndefined();
    expect(slow?.minimumOn).toBeUndefined();
  });

  it("reads a topped-up tank as sound", () => {
    const [state] = tankStates(
      [
        reading({ id: id(71), readOn: day("2026-08-02"), inches: 5 }),
        reading({ id: id(72), readOn: day("2026-09-01"), inches: 12 }),
      ],
      [straw()],
      { ...RULE, minimumInches: 4 },
    );
    expect(state?.alert).toBeUndefined();
  });
});

describe("saying what is in the tank", () => {
  it("counts straws, sires and canisters in plain words", () => {
    expect(tankContents({ straws: 1, sires: 1, canisters: [] })).toBe("1 straw from 1 sire");
    expect(tankContents({ straws: 42, sires: 5, canisters: ["1", "2", "3"] })).toBe(
      "42 straws from 5 sires, in canisters 1, 2 and 3",
    );
    expect(tankContents({ straws: 8, sires: 2, canisters: ["B"] })).toBe(
      "8 straws from 2 sires, in canister B",
    );
  });

  it("writes a depth as it is read off the stick", () => {
    expect(formatInches(6.5)).toBe("6.5 in");
    expect(formatInches(9)).toBe("9 in");
  });
});

describe("the tank on the calendar", () => {
  it("puts a never-read tank on the calendar, opening on its straws", () => {
    const entries = semenTankEntries({ straws: [straw()], rule: RULE });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      id: "tank_check:semenTank:",
      kind: "tank_check",
      module: "cattle",
      detail: "No reading on record",
      source: { entity: "semenInventory", id: id(60) },
    });
  });

  it("dates the next reading from the last, and keeps the row's id from one reading to the next", () => {
    const first = semenTankEntries({ readings: [reading()], straws: [straw()], rule: RULE });
    const second = semenTankEntries({
      readings: [reading(), reading({ id: id(71), readOn: day("2026-12-02") })],
      straws: [straw()],
      rule: RULE,
    });
    expect(first[0]?.at).toEqual(day("2026-12-01"));
    expect(first[0]?.detail).toBe("9 in at the last reading");
    expect(second[0]?.id).toBe(first[0]?.id);
    expect(second[0]?.at).toEqual(day("2027-03-03"));
  });

  it("raises frost with what stands to be lost, and drops it at the next sound reading", () => {
    const frosted = semenTankEntries({
      readings: [reading({ frost: true })],
      straws: [straw({ tank: "Shop" })],
      rule: RULE,
    });
    expect(frosted.map((entry) => entry.kind)).toEqual(["tank_check"]);

    const named = semenTankEntries({
      readings: [reading({ frost: true, tank: "Shop" })],
      straws: [straw({ tank: "Shop" })],
      rule: RULE,
    });
    const alert = named.find((entry) => entry.kind === "tank_alert");
    expect(alert?.title).toBe("Shop semen tank — frost on the outside. Move the straws");
    expect(alert?.detail).toBe("6 straws from 1 sire, in canister 1");
    expect(alert?.at).toEqual(day("2026-09-01"));

    const sound = semenTankEntries({
      readings: [
        reading({ frost: true, tank: "Shop" }),
        reading({ id: id(71), tank: "Shop", readOn: day("2026-09-02") }),
      ],
      straws: [straw({ tank: "Shop" })],
      rule: RULE,
    });
    expect(sound.some((entry) => entry.kind === "tank_alert")).toBe(false);
  });

  it("says how low a low tank is and what the minimum is", () => {
    const entries = semenTankEntries({
      readings: [reading({ inches: 3.5 })],
      straws: [straw()],
      rule: { ...RULE, minimumInches: 4 },
    });
    const alert = entries.find((entry) => entry.kind === "tank_alert");
    expect(alert?.title).toBe("Semen tank is low: 3.5 in. Fill it or move the straws");
    expect(alert?.detail).toBe("The minimum is 4 in. 6 straws from 1 sire, in canister 1");
  });

  it("dates a falling tank at the day it reaches the minimum", () => {
    const entries = semenTankEntries({
      readings: [
        reading({ id: id(71), readOn: day("2026-08-02"), inches: 11 }),
        reading({ id: id(72), readOn: day("2026-09-01"), inches: 9 }),
      ],
      straws: [straw()],
      rule: { ...RULE, minimumInches: 4 },
    });
    const alert = entries.find((entry) => entry.kind === "tank_alert");
    expect(alert?.at).toEqual(day("2026-11-15"));
    expect(alert?.detail).toBe("11 in down to 9 in. 6 straws from 1 sire, in canister 1");
  });
});
