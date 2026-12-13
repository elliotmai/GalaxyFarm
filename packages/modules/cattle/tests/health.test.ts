import { describe, expect, it } from "vitest";

import { quantity, startOfDay, type Ulid } from "@galaxy-farm/core";

import {
  animalsUnderWithdrawal,
  boosterDue,
  boosterGiven,
  healthHistoryFor,
  healthRecordSchema,
  isClearForSale,
  isUnderWithdrawal,
  needsProduct,
  nextDose,
  withdrawalEndDate,
  type HealthRecord,
} from "../src/domain/health-record.js";
import {
  drawDose,
  expiringSoon,
  isExpired,
  isLowStock,
  medInventorySchema,
  type MedInventory,
} from "../src/domain/med-inventory.js";
import { deliveryRefusal } from "../src/domain/processing-record.js";
import {
  averageDailyGain,
  lifetimeGain,
  unadjusted205DayWeight,
  adjusted205DayWeight,
  damAgeAtCalving,
  weightIn,
  weightRecordSchema,
  weightsFor,
  type WeightRecord,
} from "../src/domain/weight-record.js";

/**
 * Health, withdrawal, medicine and weights (spec §5.2).
 *
 * The withdrawal clock is the one derived value here with a legal edge on it:
 * an animal inside a withdrawal period must not enter the food chain. §5.2
 * calls it "critical for beef" and it is the reason these tests are more
 * suspicious than the rest.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const AT = new Date("2026-08-11T12:00:00Z");

const health = (over: Partial<HealthRecord> = {}): HealthRecord => ({
  id: id(1),
  propertyId: id(0),
  createdAt: AT,
  updatedAt: AT,
  animalId: id(2),
  type: "treatment",
  date: new Date("2026-08-01T00:00:00Z"),
  product: "Draxxin",
  withdrawalDays: 18,
  ...over,
});

describe("withdrawalEndDate", () => {
  it("adds the withdrawal to the treatment date", () => {
    expect(withdrawalEndDate(health())).toEqual(new Date("2026-08-19T00:00:00Z"));
  });

  it("distinguishes no withdrawal from a withdrawal of zero", () => {
    // "No withdrawal" and "cleared today" are different sentences on an
    // animal's page, and the difference is whether anyone has to wait.
    expect(withdrawalEndDate(health({ withdrawalDays: undefined }))).toBeUndefined();
    expect(withdrawalEndDate(health({ withdrawalDays: 0 }))).toEqual(
      new Date("2026-08-01T00:00:00Z"),
    );
  });
});

describe("isUnderWithdrawal", () => {
  it("holds the animal until the clearance date and releases it on the day", () => {
    expect(isUnderWithdrawal(health(), new Date("2026-08-18T23:00:00Z"))).toBe(true);
    expect(isUnderWithdrawal(health(), new Date("2026-08-19T00:00:00Z"))).toBe(false);
  });

  it("never holds an animal for a product with no withdrawal", () => {
    expect(isUnderWithdrawal(health({ withdrawalDays: undefined }), AT)).toBe(false);
  });
});

describe("animalsUnderWithdrawal", () => {
  it("reports the latest clearance when an animal was treated twice", () => {
    // Two treatments a week apart clear on the later of the two. Reporting the
    // earlier one would clear an animal that is not clear — the direction of
    // this mistake is the one that matters.
    const first = health({ id: id(3), date: new Date("2026-08-01"), withdrawalDays: 18 });
    const second = health({ id: id(4), date: new Date("2026-08-08"), withdrawalDays: 18 });

    const [status] = animalsUnderWithdrawal([first, second], new Date("2026-08-10"));

    expect(status?.clearsOn).toEqual(new Date("2026-08-26T00:00:00Z"));
  });

  it("does not let a later, shorter withdrawal shorten an earlier longer one", () => {
    const long = health({ id: id(5), date: new Date("2026-08-01"), withdrawalDays: 60 });
    const short = health({ id: id(6), date: new Date("2026-08-08"), withdrawalDays: 3 });

    const [status] = animalsUnderWithdrawal([long, short], new Date("2026-08-10"));

    expect(status?.clearsOn).toEqual(new Date("2026-09-30T00:00:00Z"));
  });

  it("orders the board as a queue, soonest first", () => {
    const later = health({
      id: id(7),
      animalId: id(20),
      date: new Date("2026-08-10"),
      withdrawalDays: 30,
    });
    const sooner = health({
      id: id(8),
      animalId: id(21),
      date: new Date("2026-08-10"),
      withdrawalDays: 5,
    });

    const board = animalsUnderWithdrawal([later, sooner], new Date("2026-08-11"));

    expect(board.map((row) => row.animalId)).toEqual([id(21), id(20)]);
  });

  it("counts the days left, rounding up so a part-day still counts", () => {
    const [status] = animalsUnderWithdrawal([health()], new Date("2026-08-18T13:00:00Z"));
    expect(status?.daysRemaining).toBe(1);
  });

  it("drops an animal off the board once it clears", () => {
    expect(animalsUnderWithdrawal([health()], new Date("2026-09-01"))).toEqual([]);
  });
});

describe("isClearForSale", () => {
  it("refuses an animal inside any withdrawal", () => {
    expect(isClearForSale([health()], id(2), new Date("2026-08-10"))).toBe(false);
  });

  it("clears an animal whose withdrawals have all passed", () => {
    expect(isClearForSale([health()], id(2), new Date("2026-09-01"))).toBe(true);
  });

  it("clears an animal that was never treated", () => {
    expect(isClearForSale([health()], id(99), AT)).toBe(true);
  });
});

describe("deliveryRefusal", () => {
  // Every form saves a day at noon; treated 1 August with 18 days clears on the 19th.
  const treated = health({ date: new Date("2026-08-01T12:00:00Z") });
  const on = (day: string) => new Date(`${day}T12:00:00Z`);

  it("refuses a delivery the day before she clears, and names what holds her", () => {
    const refusal = deliveryRefusal([treated], id(2), on("2026-08-18"));
    expect(refusal?.clearsOn).toEqual(startOfDay(on("2026-08-19")));
    expect(refusal?.daysRemaining).toBe(1);
    expect(refusal?.product).toBe("Draxxin");
  });

  it("allows a delivery on the day she clears", () => {
    expect(deliveryRefusal([treated], id(2), on("2026-08-19"))).toBeUndefined();
  });

  it("holds to the later of two withdrawals", () => {
    const longer = health({
      id: id(3),
      date: on("2026-08-05"),
      product: "Nuflor",
      withdrawalDays: 28,
    });
    const refusal = deliveryRefusal([treated, longer], id(2), on("2026-08-20"));
    expect(refusal?.clearsOn).toEqual(startOfDay(on("2026-09-02")));
    expect(refusal?.product).toBe("Nuflor");
  });

  it("ignores another animal's withdrawal", () => {
    expect(deliveryRefusal([treated], id(99), on("2026-08-10"))).toBeUndefined();
  });

  it("does not count a treatment given after the delivery day", () => {
    // A delivery typed in late, for a day before she was treated.
    expect(deliveryRefusal([treated], id(2), on("2026-07-30"))).toBeUndefined();
  });

  it("counts a treatment given on the delivery day", () => {
    expect(deliveryRefusal([treated], id(2), on("2026-08-01"))).toBeDefined();
  });

  it("allows the clearance day when the clocks change inside the withdrawal", () => {
    // Local noon, as the forms save it. 18 days of 24 hours from 1 March lands
    // at 1 pm on the 19th where the clocks go forward on the 8th: held to the
    // instant, noon on the 19th would still be refused.
    const march = health({ date: new Date(2026, 2, 1, 12) });

    expect(deliveryRefusal([march], id(2), new Date(2026, 2, 18, 12))).toBeDefined();
    expect(deliveryRefusal([march], id(2), new Date(2026, 2, 19, 12))).toBeUndefined();

    // And the other way, where they go back on 1 November.
    const october = health({ date: new Date(2026, 9, 25, 12) });
    expect(deliveryRefusal([october], id(2), new Date(2026, 10, 11, 12))).toBeDefined();
    expect(deliveryRefusal([october], id(2), new Date(2026, 10, 12, 12))).toBeUndefined();
  });

  it("counts calendar days from a treatment written just after midnight on a clock change", () => {
    // Half past midnight on the day the clocks go back, one day of withdrawal:
    // 24 hours on is 11:30 that same night, but she clears the next day.
    const fallBack = health({ date: new Date(2026, 10, 1, 0, 30), withdrawalDays: 1 });
    expect(deliveryRefusal([fallBack], id(2), new Date(2026, 10, 1, 12))?.daysRemaining).toBe(1);
    expect(deliveryRefusal([fallBack], id(2), new Date(2026, 10, 2, 12))).toBeUndefined();

    // Late on the night before they go forward: 24 hours on is half past
    // midnight two days later, but she clears the very next day.
    const springForward = health({ date: new Date(2026, 2, 7, 23, 30), withdrawalDays: 1 });
    expect(deliveryRefusal([springForward], id(2), new Date(2026, 2, 7, 12))).toBeDefined();
    expect(deliveryRefusal([springForward], id(2), new Date(2026, 2, 8, 12))).toBeUndefined();
  });

  it("is held to the day whatever the time of day either was written at", () => {
    const morning = health({ date: new Date(2026, 7, 1, 6, 30) });

    expect(deliveryRefusal([morning], id(2), new Date(2026, 7, 18, 23, 0))).toBeDefined();
    expect(deliveryRefusal([morning], id(2), new Date(2026, 7, 19, 0, 5))).toBeUndefined();
    // Treated in the evening, delivered that morning: the same day counts.
    const evening = health({ date: new Date(2026, 7, 1, 19) });
    expect(deliveryRefusal([evening], id(2), new Date(2026, 7, 1, 8))).toBeDefined();
  });
});

describe("boosterDue", () => {
  const shot = health({
    id: id(10),
    type: "vaccination",
    product: "Bovi-Shield Gold",
    date: new Date("2026-08-01"),
    boosterDueOn: new Date("2026-08-22"),
    withdrawalDays: undefined,
  });

  it("raises the booster inside the lead time", () => {
    const due = boosterDue([shot], new Date("2026-08-16"), 7);
    expect(due).toHaveLength(1);
    expect(due[0]?.overdue).toBe(false);
  });

  it("stays quiet while it is still far off", () => {
    expect(boosterDue([shot], new Date("2026-08-01"), 7)).toEqual([]);
  });

  it("marks a missed booster overdue rather than dropping it", () => {
    const due = boosterDue([shot], new Date("2026-09-01"), 7);
    expect(due[0]?.overdue).toBe(true);
  });

  it("treats the second shot itself as completion", () => {
    // There is no separate "done" flag: the booster is a health record. Asking
    // someone to log it twice guarantees the two disagree.
    const second = health({
      id: id(11),
      type: "vaccination",
      product: "Bovi-Shield Gold",
      date: new Date("2026-08-22"),
      withdrawalDays: undefined,
    });

    expect(boosterDue([shot, second], new Date("2026-09-01"), 7)).toEqual([]);
  });

  it("does not accept a different product as the booster", () => {
    const unrelated = health({
      id: id(12),
      type: "vaccination",
      product: "Vision 7",
      date: new Date("2026-08-25"),
      withdrawalDays: undefined,
    });

    expect(boosterDue([shot, unrelated], new Date("2026-09-01"), 7)).toHaveLength(1);
  });
});

describe("healthRecordSchema", () => {
  it("accepts a treatment", () => {
    expect(healthRecordSchema.safeParse(health()).success).toBe(true);
  });

  it("accepts a farrier or dental visit, which only a horse gets", () => {
    expect(healthRecordSchema.safeParse({ ...health(), type: "farrier" }).success).toBe(true);
    expect(healthRecordSchema.safeParse({ ...health(), type: "dental" }).success).toBe(true);
  });

  it("refuses a type it does not know", () => {
    expect(healthRecordSchema.safeParse({ ...health(), type: "chiropractic" }).success).toBe(false);
  });

  it("refuses a booster scheduled before the shot", () => {
    const result = healthRecordSchema.safeParse({
      ...health(),
      boosterDueOn: new Date("2026-07-01"),
    });
    expect(result.success).toBe(false);
  });
});

describe("what a treatment has to say (CATTLE-R7)", () => {
  const issues = (over: Partial<HealthRecord>) => {
    const parsed = healthRecordSchema.safeParse(health(over));
    return parsed.success ? [] : parsed.error.issues.map((issue) => issue.path.join("."));
  };

  it("refuses a treatment, a vaccination or a worming that names no product", () => {
    for (const type of ["treatment", "vaccination", "deworming"] as const) {
      expect(needsProduct(type)).toBe(true);
      expect(issues({ type, product: undefined })).toEqual(["product"]);
      expect(issues({ type, product: "   " })).toEqual(["product"]);
    }
  });

  it("asks no product of an exam, an injury, a trim or a float", () => {
    for (const type of ["exam", "injury", "farrier", "dental"] as const) {
      expect(needsProduct(type)).toBe(false);
      expect(issues({ type, product: undefined, withdrawalDays: undefined })).toEqual([]);
    }
  });

  it("refuses a dose of nothing, and keeps a real one with its unit", () => {
    expect(issues({ dose: quantity(0, "ml") })).toEqual(["dose"]);
    expect(issues({ dose: quantity(-2, "ml") })).toEqual(["dose"]);

    const parsed = healthRecordSchema.parse(health({ dose: quantity(6, "ml") }));
    expect(parsed.dose).toEqual({ amount: 6, unit: "ml" });
  });

  it("keeps the lot off the bottle", () => {
    const parsed = healthRecordSchema.parse(health({ lotNumber: "A1234" }));
    expect(parsed.lotNumber).toBe("A1234");
  });
});

describe("healthHistoryFor", () => {
  it("returns one animal's records, most recent first", () => {
    const older = health({ id: id(13), date: new Date("2026-01-01") });
    const other = health({ id: id(14), animalId: id(88) });

    expect(healthHistoryFor([older, health(), other], id(2)).map((r) => r.id)).toEqual([
      id(1),
      id(13),
    ]);
  });
});

// ---------------------------------------------------------------- medicine

const med = (over: Partial<MedInventory> = {}): MedInventory => ({
  id: id(30),
  propertyId: id(0),
  createdAt: AT,
  updatedAt: AT,
  product: "Draxxin",
  category: "antibiotic",
  onHand: quantity(250, "ml"),
  expiresOn: new Date("2026-09-01"),
  defaultWithdrawalDays: 18,
  ...over,
});

describe("expiringSoon", () => {
  it("raises a bottle inside the lead time", () => {
    expect(expiringSoon([med()], AT, 30)).toHaveLength(1);
  });

  it("keeps already-expired stock in the list", () => {
    // A bottle that went out of date last month is still in the fridge and
    // still the one somebody reaches for at six in the morning.
    const stale = med({ id: id(31), expiresOn: new Date("2026-07-01") });
    expect(expiringSoon([stale], AT, 30)).toHaveLength(1);
    expect(isExpired(stale, AT)).toBe(true);
  });

  it("ignores stock with no expiry recorded", () => {
    expect(expiringSoon([med({ expiresOn: undefined })], AT, 30)).toEqual([]);
  });

  it("orders soonest first", () => {
    const later = med({ id: id(32), expiresOn: new Date("2026-12-01") });
    expect(expiringSoon([later, med()], AT, 200).map((m) => m.id)).toEqual([id(30), id(32)]);
  });
});

describe("drawDose", () => {
  it("takes the dose off the shelf", () => {
    const result = drawDose(med(), quantity(15, "ml"), AT);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.item.onHand).toEqual(quantity(235, "ml"));
  });

  it("refuses to go negative rather than clamping at zero", () => {
    // §4.5 clause 2 names this class of invariant as domain logic. A fridge
    // showing minus two bottles is a fridge nobody trusts, and the honest
    // reading is that the count was wrong before the dose.
    const result = drawDose(med({ onHand: quantity(10, "ml") }), quantity(15, "ml"), AT);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/10 ml on hand/);
  });

  it("refuses to draw one unit out of stock held in another", () => {
    const result = drawDose(med(), quantity(1, "dose"), AT);
    expect(result.ok).toBe(false);
  });

  it("refuses a dose of nothing", () => {
    expect(drawDose(med(), quantity(0, "ml"), AT).ok).toBe(false);
  });
});

describe("medInventorySchema", () => {
  it("accepts a bottle", () => {
    expect(medInventorySchema.safeParse(med()).success).toBe(true);
  });

  it("accepts a low-stock line, and refuses a negative one", () => {
    expect(medInventorySchema.safeParse(med({ lowStockAt: 50 })).success).toBe(true);
    expect(medInventorySchema.safeParse(med({ lowStockAt: -1 })).success).toBe(false);
  });
});

describe("isLowStock", () => {
  it("is low at or below the line, and not above it", () => {
    expect(isLowStock(med({ onHand: quantity(50, "ml"), lowStockAt: 50 }))).toBe(true);
    expect(isLowStock(med({ onHand: quantity(20, "ml"), lowStockAt: 50 }))).toBe(true);
    expect(isLowStock(med({ onHand: quantity(51, "ml"), lowStockAt: 50 }))).toBe(false);
  });

  it("is never low without a line, even when the bottle is empty", () => {
    expect(isLowStock(med({ onHand: quantity(0, "ml") }))).toBe(false);
  });

  it("is low at zero when the line is zero", () => {
    expect(isLowStock(med({ onHand: quantity(0, "ml"), lowStockAt: 0 }))).toBe(true);
  });
});

// ---------------------------------------------------------------- weights

const weight = (over: Partial<WeightRecord> = {}): WeightRecord => ({
  id: id(40),
  propertyId: id(0),
  createdAt: AT,
  updatedAt: AT,
  animalId: id(2),
  date: new Date("2026-11-22"),
  weightLb: 78,
  context: "birth",
  ...over,
});

describe("adjusted205DayWeight", () => {
  const birth = weight();
  // 205 days: the unadjusted weight is the weaning weight, 578 lb.
  const weaning = weight({
    id: id(41),
    date: new Date("2027-06-15"),
    weightLb: 578,
    context: "weaning",
  });

  it("adds the federation's pounds for a young or old dam, by the calf's sex", () => {
    expect(adjusted205DayWeight(birth, weaning, "male", 2)).toEqual({
      kind: "adjusted",
      weightLb: 638,
      damAgeYears: 2,
    });
    expect(adjusted205DayWeight(birth, weaning, "female", 3)).toMatchObject({ weightLb: 614 });
    expect(adjusted205DayWeight(birth, weaning, "steer", 7)).toMatchObject({ weightLb: 578 });
    expect(adjusted205DayWeight(birth, weaning, "female", 12)).toMatchObject({ weightLb: 596 });
  });

  it("is worked only from 160 to 250 days, and says so", () => {
    const early = weight({
      id: id(43),
      date: new Date("2027-04-01"),
      weightLb: 400,
      context: "weaning",
    });
    const result = adjusted205DayWeight(birth, early, "male", 5);
    expect(result.kind).toBe("none");
    expect(result.kind === "none" ? result.reason : "").toMatch(/^Weaned at 130 days/);
  });

  it("says what it needs when the dam's age or the calf's sex is missing", () => {
    expect(adjusted205DayWeight(birth, weaning, "male", undefined)).toEqual({
      kind: "none",
      reason: "Adjusted needs the dam's birth date",
    });
    expect(adjusted205DayWeight(birth, weaning, "unknown", 5)).toMatchObject({ kind: "none" });
    // Born after her calf: a mistyped date, not a young cow.
    expect(adjusted205DayWeight(birth, weaning, "female", -1)).toEqual({
      kind: "none",
      reason: "Check the dam's birth date",
    });
  });
});

describe("damAgeAtCalving", () => {
  it("counts whole years to the calf's birthday", () => {
    expect(damAgeAtCalving(new Date(2023, 2, 10), new Date(2026, 2, 9))).toBe(2);
    expect(damAgeAtCalving(new Date(2023, 2, 10), new Date(2026, 2, 10))).toBe(3);
  });
});

describe("averageDailyGain", () => {
  it("divides the gain by the days between", () => {
    const birth = weight();
    const weaning = weight({
      id: id(41),
      date: new Date("2027-06-15"),
      weightLb: 578,
      context: "weaning",
    });

    // 500 lb over 205 days.
    expect(averageDailyGain(birth, weaning)).toBeCloseTo(500 / 205, 6);
  });

  it("says nothing for two weights taken the same day", () => {
    // "What did she gain per day over zero days" has no answer, and Infinity
    // renders as a very impressive calf.
    expect(averageDailyGain(weight(), weight({ id: id(42), weightLb: 90 }))).toBeUndefined();
  });
});

describe("unadjusted205DayWeight", () => {
  it("projects the weaning weight to 205 days", () => {
    const birth = weight();
    const weaning = weight({
      id: id(43),
      date: new Date("2027-06-15"),
      weightLb: 578,
      context: "weaning",
    });

    expect(unadjusted205DayWeight(birth, weaning)).toBeCloseTo(578, 6);
  });

  it("scales a calf weaned early up to the 205-day figure", () => {
    const birth = weight();
    const early = weight({
      id: id(44),
      date: new Date("2027-05-06"),
      weightLb: 478,
      context: "weaning",
    });

    // 165 days, 400 lb gained → (400/165)*205 + 78.
    expect(unadjusted205DayWeight(birth, early)).toBeCloseTo((400 / 165) * 205 + 78, 6);
  });

  it("says nothing when the two weights share a date", () => {
    expect(unadjusted205DayWeight(weight(), weight({ id: id(45) }))).toBeUndefined();
  });
});

describe("weightsFor and weightIn", () => {
  it("orders oldest first, which is what a growth chart wants", () => {
    const later = weight({ id: id(46), date: new Date("2027-06-15"), context: "weaning" });
    expect(weightsFor([later, weight()], id(2)).map((w) => w.id)).toEqual([id(40), id(46)]);
  });

  it("finds a weight by its context", () => {
    const weaning = weight({ id: id(47), date: new Date("2027-06-15"), context: "weaning" });
    expect(weightIn([weight(), weaning], id(2), "weaning")?.id).toBe(id(47));
    expect(weightIn([weight()], id(2), "yearling")).toBeUndefined();
  });
});

describe("lifetimeGain", () => {
  it("measures first to last rather than averaging the intervals", () => {
    // The intervals are unevenly spaced. Averaging them would weight a
    // fortnight between two chute visits the same as the six months after it.
    const birth = weight();
    const middle = weight({ id: id(48), date: new Date("2026-12-06"), weightLb: 110 });
    const last = weight({ id: id(49), date: new Date("2027-06-15"), weightLb: 578 });

    expect(lifetimeGain([birth, middle, last], id(2))).toBeCloseTo(500 / 205, 6);
  });

  it("says nothing for an animal weighed once", () => {
    expect(lifetimeGain([weight()], id(2))).toBeUndefined();
    expect(lifetimeGain([], id(2))).toBeUndefined();
  });
});

describe("weightRecordSchema", () => {
  it("refuses a weight of zero", () => {
    expect(weightRecordSchema.safeParse({ ...weight(), weightLb: 0 }).success).toBe(false);
  });

  it("accepts a real weight", () => {
    expect(weightRecordSchema.safeParse(weight()).success).toBe(true);
  });
});

describe("boosterGiven: the next dose answers the reminder (decision 99)", () => {
  const first = health({
    id: id(20),
    type: "treatment",
    product: "Heartworm chew",
    date: new Date("2026-08-01T00:00:00Z"),
    boosterDueOn: new Date("2026-08-31T00:00:00Z"),
    withdrawalDays: undefined,
  });
  const later = (over: Partial<HealthRecord>) =>
    health({
      id: id(21),
      type: "treatment",
      product: "Heartworm chew",
      date: new Date("2026-08-28T00:00:00Z"),
      withdrawalDays: undefined,
      ...over,
    });

  it("counts a dose given a few days early", () => {
    expect(boosterGiven(first, [first, later({})])).toBe(true);
    expect(boosterDue([first, later({})], new Date("2026-09-05"), 7)).toEqual([]);
  });

  it("reads the product as people type it: case and stray spaces aside", () => {
    expect(boosterGiven(first, [first, later({ product: " heartworm CHEW " })])).toBe(true);
  });

  it("does not count an earlier dose, another animal's, another product or a deleted one", () => {
    expect(boosterGiven(first, [first])).toBe(false);
    expect(boosterGiven(first, [first, later({ date: new Date("2026-07-01T00:00:00Z") })])).toBe(
      false,
    );
    // The same chew logged nine days in, for something else: nearer the
    // first dose than the day the next was due, so the reminder stays.
    expect(boosterGiven(first, [first, later({ date: new Date("2026-08-10T00:00:00Z") })])).toBe(
      false,
    );
    expect(
      boosterDue(
        [first, later({ date: new Date("2026-08-10T00:00:00Z") })],
        new Date("2026-09-05"),
        7,
      ),
    ).toHaveLength(1);
    expect(boosterGiven(first, [first, later({ animalId: id(3) })])).toBe(false);
    expect(boosterGiven(first, [first, later({ product: "Flea drops" })])).toBe(false);
    expect(boosterGiven(first, [first, later({ deletedAt: AT })])).toBe(false);
  });

  it("with no product written down, goes by the kind of record", () => {
    const bare = { ...first, product: undefined };
    expect(boosterGiven(bare, [bare, later({ product: undefined })])).toBe(true);
    expect(boosterGiven(bare, [bare, later({ product: undefined, type: "deworming" })])).toBe(
      false,
    );
    expect(
      boosterGiven(bare, [
        bare,
        later({ product: undefined, date: new Date("2026-08-10T00:00:00Z") }),
      ]),
    ).toBe(false);
  });
});

describe("nextDose: today's date and the product from last time (PETS-R7)", () => {
  const last = health({
    id: id(30),
    type: "deworming",
    product: "Panacur",
    dose: quantity(2, "ml"),
    route: "oral",
    date: new Date("2026-08-01T12:00:00Z"),
    boosterDueOn: new Date("2026-08-31T12:00:00Z"),
    withdrawalDays: 0,
    lotNumber: "L-1",
    notes: "Took it in cheese",
    administeredBy: "Sam",
  });
  const at = new Date("2026-09-02T14:30:00Z");

  it("copies who it is for and what was given, and nothing about that one dose", () => {
    expect(nextDose(last, at)).toEqual({
      animalId: last.animalId,
      type: "deworming",
      date: at,
      product: "Panacur",
      dose: quantity(2, "ml"),
      route: "oral",
      withdrawalDays: 0,
      boosterDueOn: new Date("2026-10-02T14:30:00Z"),
    });
  });

  it("sets the dose after it as far ahead as the last one was", () => {
    const weekly = { ...last, boosterDueOn: new Date("2026-08-08T12:00:00Z") };
    expect(nextDose(weekly, at).boosterDueOn).toEqual(new Date("2026-09-09T14:30:00Z"));
  });

  it("sets no next date when the last dose had none, and is a record the schema takes", () => {
    const { boosterDueOn: _due, ...once } = last;
    const next = nextDose(once, at);
    expect(next).not.toHaveProperty("boosterDueOn");
    expect(
      healthRecordSchema.safeParse({
        ...next,
        id: id(31),
        propertyId: id(0),
        createdAt: at,
        updatedAt: at,
      }).success,
    ).toBe(true);
  });
});
