import { describe, expect, it } from "vitest";

import { fromDollars, type PurchaseCandidate, type Ulid } from "@galaxy-farm/core";

import {
  costOfOwnership,
  currentMeter,
  equipmentSchema,
  fuelEfficiency,
  fuelLogSchema,
  latestReading,
  latestReadings,
  maintenanceDue,
  meterKey,
  maintenanceRuleSchema,
  type FuelLog,
  type MaintenanceLog,
  type MaintenanceRule,
  type MeterReading,
} from "../src/domain/equipment.js";
import {
  concerns,
  equipmentCandidateSchema,
  pricePerHour,
  pricePerMile,
  type EquipmentCandidateDetail,
} from "../src/domain/equipment-candidate.js";

/** Equipment (spec §5.6). */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const AT = new Date("2026-08-11T12:00:00Z");
const base = { propertyId: id(0), createdAt: new Date("2026-01-01"), updatedAt: AT };

const TRUCK = id(1);

const rule = (over: Partial<MaintenanceRule> = {}): MaintenanceRule => ({
  id: id(10),
  ...base,
  equipmentId: TRUCK,
  task: "Oil change",
  everyMiles: 5000,
  active: true,
  ...over,
});

const reading = (over: Partial<MeterReading> = {}): MeterReading => ({
  id: id(20),
  ...base,
  equipmentId: TRUCK,
  kind: "miles",
  value: 96_000,
  readOn: new Date("2026-08-01"),
  ...over,
});

describe("equipmentSchema", () => {
  it("accepts a trailer", () => {
    const trailer = {
      id: id(2),
      ...base,
      name: "Gooseneck cattle trailer",
      category: "trailer" as const,
      status: "in_service" as const,
      photoKeys: [],
    };

    expect(equipmentSchema.safeParse(trailer).success).toBe(true);
  });
});

describe("maintenanceRuleSchema", () => {
  it("refuses a rule with no trigger", () => {
    // A rule that never comes due is the same as not existing, except that it
    // looks like coverage on a screen.
    const result = maintenanceRuleSchema.safeParse({ ...rule(), everyMiles: undefined });
    expect(result.success).toBe(false);
  });

  it("accepts hours, miles and months together", () => {
    const combined = { ...rule(), everyHours: 100, everyMonths: 6 };
    expect(maintenanceRuleSchema.safeParse(combined).success).toBe(true);
  });
});

describe("currentMeter", () => {
  it("takes the most recent reading", () => {
    const older = reading({ id: id(21), value: 91_000, readOn: new Date("2026-05-01") });
    expect(currentMeter([older, reading()], TRUCK, "miles")).toBe(96_000);
  });

  it("keeps hours and miles apart", () => {
    const hours = reading({ id: id(22), kind: "hours", value: 410 });
    expect(currentMeter([reading(), hours], TRUCK, "hours")).toBe(410);
  });

  it("says nothing for a machine never read", () => {
    expect(currentMeter([], TRUCK, "miles")).toBeUndefined();
  });
});

describe("maintenanceDue", () => {
  const serviced: MaintenanceLog = {
    id: id(30),
    ...base,
    equipmentId: TRUCK,
    ruleId: id(10),
    task: "Oil change",
    performedOn: new Date("2026-04-01"),
    miles: 92_000,
  };

  it("comes due at the interval past the last service", () => {
    const due = maintenanceDue([rule()], [serviced], [reading()], AT);

    expect(due[0]?.reason).toBe("miles");
    expect(due[0]?.dueAtMiles).toBe(97_000);
    expect(due[0]?.overdue).toBe(false);
  });

  it("is overdue once the meter passes it", () => {
    const far = reading({ id: id(23), value: 98_500 });
    expect(maintenanceDue([rule()], [serviced], [far], AT)[0]?.overdue).toBe(true);
  });

  it("reports whichever trigger comes up first", () => {
    // §5.6 allows any combination, and the first to arrive is what keeps oil
    // in an engine that sits all winter and then runs eighty hours.
    const both = rule({ everyMonths: 3 });
    const due = maintenanceDue([both], [serviced], [reading()], AT);

    expect(due[0]?.reason).toBe("months");
    expect(due[0]?.overdue).toBe(true);
  });

  it("says why rather than only that it is due", () => {
    // "Overdue" with no explanation is a notification people dismiss.
    const due = maintenanceDue([rule({ everyMonths: 3 })], [serviced], [reading()], AT);
    expect(due[0]?.dueAt).toBeDefined();
  });

  it("ignores an inactive rule", () => {
    expect(maintenanceDue([rule({ active: false })], [], [reading()], AT)).toEqual([]);
  });

  it("measures from zero when nothing has been serviced yet", () => {
    // Nothing on record says when it was last done, so it is owed.
    expect(maintenanceDue([rule()], [], [reading()], AT)[0]?.dueAtMiles).toBe(5000);
  });

  it("reports an overdue meter over a months date that has not come up (EQUIP-R7)", () => {
    // Serviced on Apr 1 at 92,000: the 12-month date is next spring, but the
    // truck has run 6,500 miles on a 5,000-mile rule. The miles are the news.
    const both = rule({ everyMonths: 12 });
    const far = reading({ id: id(25), value: 98_500 });
    const due = maintenanceDue([both], [serviced], [far], AT);

    expect(due).toHaveLength(1);
    expect(due[0]?.reason).toBe("miles");
    expect(due[0]?.dueAtMiles).toBe(97_000);
    expect(due[0]?.overdue).toBe(true);
  });

  it("measures from the meter on the service day when the miles were left blank", () => {
    // EQUIP-R6. A blank used to count as zero, so the next 5,000-mile change
    // on a 96,000-mile truck was "due at 5,000" and overdue on the spot.
    const blank: MaintenanceLog = { ...serviced, miles: undefined };
    const atService = reading({ id: id(24), value: 92_400, readOn: new Date("2026-03-28") });
    const due = maintenanceDue([rule()], [blank], [atService, reading()], AT);

    expect(due[0]?.dueAtMiles).toBe(97_400);
    expect(due[0]?.overdue).toBe(false);
  });

  it("falls to the first reading after the service when none came before it", () => {
    const blank: MaintenanceLog = { ...serviced, miles: undefined };
    const due = maintenanceDue([rule()], [blank], [reading()], AT);

    expect(due[0]?.dueAtMiles).toBe(101_000);
    expect(due[0]?.overdue).toBe(false);
  });

  it("skips a meter trigger on a machine with no readings", () => {
    // Otherwise every unread machine would report due at zero.
    expect(maintenanceDue([rule()], [], [], AT)).toEqual([]);
  });
});

describe("costOfOwnership and fuelEfficiency", () => {
  const fuel = (over: Partial<FuelLog> = {}): FuelLog => ({
    id: id(40),
    ...base,
    equipmentId: TRUCK,
    gallons: 22,
    cost: fromDollars(70),
    filledOn: new Date("2026-07-01"),
    miles: 95_000,
    ...over,
  });

  it("adds maintenance and fuel", () => {
    const serviced: MaintenanceLog = {
      id: id(31),
      ...base,
      equipmentId: TRUCK,
      task: "Oil change",
      performedOn: new Date("2026-04-01"),
      cost: fromDollars(95),
    };

    expect(costOfOwnership(TRUCK, [serviced], [fuel()])).toEqual(fromDollars(165));
  });

  it("computes tank to tank, dropping the first fill", () => {
    // The first fill replaced fuel burned before the first reading, so counting
    // it overstates consumption and understates the mileage.
    const second = fuel({ id: id(41), gallons: 20, miles: 95_400 });
    expect(fuelEfficiency([fuel(), second], TRUCK)).toBeCloseTo(20, 6);
  });

  it("says nothing from a single fill", () => {
    expect(fuelEfficiency([fuel()], TRUCK)).toBeUndefined();
  });

  it("accepts a fill from the farm tank with no price, and leaves it out of the cost", () => {
    // Gallons and the odometer still give miles per gallon; no receipt is not
    // a free tank (migration 0038).
    const tank = fuel({ id: id(42), cost: undefined, gallons: 20, miles: 95_400 });
    expect(fuelLogSchema.safeParse(tank).success).toBe(true);
    expect(costOfOwnership(TRUCK, [], [fuel(), tank])).toEqual(fromDollars(70));
    expect(fuelEfficiency([fuel(), tank], TRUCK)).toBeCloseTo(20, 6);
  });
});

describe("latestReadings", () => {
  const history = [
    reading({ id: id(60), value: 95_000, readOn: new Date("2026-06-01") }),
    reading({ id: id(61), value: 96_000, readOn: new Date("2026-08-01") }),
    reading({ id: id(62), kind: "hours", value: 410, readOn: new Date("2026-07-01") }),
    reading({ id: id(63), equipmentId: id(2), value: 12, readOn: new Date("2026-08-02") }),
    // The same day: a meter only climbs, so the higher one is the latest.
    reading({ id: id(64), value: 1, readOn: new Date("2026-08-01") }),
  ];

  it("takes the higher of two readings on one day, whatever their times", () => {
    // Typed in the farm app with only a date (noon), after the barn tablet
    // took a reading at seven that evening.
    const tablet = reading({
      id: id(65),
      kind: "hours",
      value: 515.5,
      readOn: new Date("2026-12-14T19:14:00"),
    });
    const typed = reading({
      id: id(66),
      kind: "hours",
      value: 530,
      readOn: new Date("2026-12-14T12:00:00"),
    });
    expect(latestReading([tablet, typed], TRUCK, "hours")).toBe(typed);
    expect(latestReadings([tablet, typed]).get(meterKey(TRUCK, "hours"))).toBe(typed);
    // Days apart, the clock decides, as before.
    const older = reading({
      id: id(67),
      kind: "hours",
      value: 600,
      readOn: new Date("2026-11-01T12:00:00"),
    });
    expect(latestReading([older, typed], TRUCK, "hours")).toBe(typed);
  });

  it("indexes the same answer latestReading gives, for every meter", () => {
    const latest = latestReadings(history);
    for (const [machine, kind] of [
      [TRUCK, "miles"],
      [TRUCK, "hours"],
      [id(2), "miles"],
    ] as const) {
      expect(latest.get(meterKey(machine, kind))).toBe(latestReading(history, machine, kind));
    }
    expect(latest.get(meterKey(id(2), "hours"))).toBeUndefined();
  });
});

// ---------------------------------------------------------------- candidates

const candidate: Pick<PurchaseCandidate, "askingPrice" | "additionalCosts"> = {
  askingPrice: fromDollars(34_500),
  additionalCosts: [{ label: "Hauling", amount: fromDollars(900) }],
};

const detail: EquipmentCandidateDetail = {
  candidateId: id(50),
  category: "vehicle",
  make: "Ford",
  model: "F-250",
  year: 2018,
  mileage: 96_000,
  serviceHistoryAvailable: true,
  titleStatus: "clean",
};

describe("pricePerMile and pricePerHour", () => {
  it("divides total acquisition cost, not the sticker price", () => {
    // §5.1: the sticker price "is the one number that never decides anything".
    // A truck two states away with a $900 haul is not the cheap one.
    expect(pricePerMile(candidate, detail)?.cents).toBeCloseTo(3_540_000 / 96_000, 6);
  });

  it("says nothing at zero, because the question does not apply", () => {
    expect(pricePerMile(candidate, { mileage: 0 })).toBeUndefined();
    expect(pricePerHour(candidate, {})).toBeUndefined();
  });

  it("divides by hours for a tractor", () => {
    expect(pricePerHour(candidate, { engineHours: 1200 })?.cents).toBeCloseTo(3_540_000 / 1200, 6);
  });
});

describe("concerns", () => {
  it("names what to ask about before handing over money", () => {
    const rough = concerns({
      ...detail,
      titleStatus: "lien",
      serviceHistoryAvailable: false,
      knownFaults: "Rear main seal weeps",
      condition: "rough",
    });

    expect(rough).toEqual([
      "There is a lien on the title",
      "No service history",
      "Known faults: Rear main seal weeps",
      "Condition listed as rough",
    ]);
  });

  it("says nothing about a clean one", () => {
    expect(concerns(detail)).toEqual([]);
  });

  it("is a list rather than a score", () => {
    // §5.1's comparison view is for a decision made away from the screen; a
    // single number flattens the things somebody needs to weigh themselves.
    expect(Array.isArray(concerns(detail))).toBe(true);
  });
});

describe("equipmentCandidateSchema", () => {
  it("accepts a real listing", () => {
    expect(equipmentCandidateSchema.safeParse(detail).success).toBe(true);
  });
});

import { openRepairsOf, repairDownReason, statusAfterRepairs } from "../src/domain/equipment.js";

describe("down until fixed (EQUIP-R16)", () => {
  const M = "01ARZ3NDEKTSV4RRFFQ69G5M01";
  const repair = (id: string, symptom: string, day: number, fixed = false) =>
    ({
      id,
      propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FP1",
      createdAt: new Date(0),
      updatedAt: new Date(0),
      equipmentId: M,
      kind: "repair",
      task: symptom,
      symptom,
      performedOn: new Date(2026, 11, day),
      ...(fixed ? { fixedOn: new Date(2026, 11, day + 1) } : {}),
    }) as never;
  const a = repair("a", "Tires", 1);
  const b = repair("b", "Lights", 2);

  it("lists open repairs oldest first and names them", () => {
    const open = openRepairsOf([b, repair("c", "Old", 1, true), a], M as never);
    expect(open.map((log: { id: string }) => log.id)).toEqual(["a", "b"]);
    expect(repairDownReason(open)).toBe("Tires, Lights");
  });

  it("goes down with the list, narrows it, and comes back when the last closes", () => {
    expect(statusAfterRepairs({ status: "in_service" }, [], [a], true)).toEqual({
      status: "down",
      downReason: "Tires",
    });
    expect(statusAfterRepairs({ status: "in_service" }, [], [a], false)).toBeUndefined();
    // Running with open repairs: fixing one, editing one or a clean check leaves it running.
    expect(statusAfterRepairs({ status: "in_service" }, [a, b], [b], true)).toBeUndefined();
    expect(statusAfterRepairs({ status: "in_service" }, [a], [a], true)).toBeUndefined();
    expect(
      statusAfterRepairs({ status: "down", downReason: "Tires, Lights" }, [a, b], [b], true),
    ).toEqual({ downReason: "Lights" });
    expect(statusAfterRepairs({ status: "down", downReason: "Lights" }, [b], [], true)).toEqual({
      status: "in_service",
      downReason: undefined,
    });
  });

  it("leaves a machine set down by hand alone", () => {
    const manual = { status: "down" as const, downReason: "Waiting on parts" };
    expect(statusAfterRepairs(manual, [a], [], true)).toBeUndefined();
    expect(statusAfterRepairs(manual, [], [], true)).toBeUndefined();
    expect(statusAfterRepairs(manual, [a], [a, b], true)).toBeUndefined();
  });
});
