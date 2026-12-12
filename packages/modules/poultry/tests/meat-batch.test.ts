import { describe, expect, it } from "vitest";

import { fromDollars, type Ulid } from "@galaxy-farm/core";

import {
  BROODER_WEEKS,
  DEFAULT_GROW_WEEKS,
  FEED_LB_PER_BIRD,
  ageAtProcessing,
  batchAgeDays,
  batchCosts,
  batchPlan,
  batchStage,
  birdsStarted,
  daysUntil,
  dressedYield,
  meatBatchCalendarEntries,
  meatBatchSchema,
  type MeatBatch,
} from "../src/domain/meat-batch.js";

/** A batch of meat birds (POULTRY-R15, R16, R17). Made-up batches only. */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
/** A typed day, stored the way the screens store one: midday, local. */
const day = (month: number, date: number) => new Date(2027, month - 1, date, 12);
const base = { propertyId: id(0), createdAt: day(1, 1), updatedAt: day(1, 1) };

const batch = (over: Partial<MeatBatch> = {}): MeatBatch => ({
  id: id(1),
  ...base,
  name: "Spring broilers",
  ordered: 25,
  ...over,
});

/** The requirement's own example: 25 in, 25 processed, 430 lb live, 330 lb dressed. */
const FINISHED = batch({
  arrivedOn: day(4, 6),
  processOn: day(6, 1),
  processed: 25,
  liveWeightLb: 430,
  dressedWeightLb: 330,
  chickCost: fromDollars(60),
  feedCost: fromDollars(120),
  processingCost: fromDollars(40),
});

const problems = (value: unknown) => {
  const parsed = meatBatchSchema.safeParse(value);
  return parsed.success
    ? []
    : parsed.error.issues.map((issue) => `${issue.path[0]}: ${issue.message}`);
};

describe("meatBatchSchema", () => {
  it("takes a batch with only a name and a count, and a full one", () => {
    expect(problems(batch())).toEqual([]);
    expect(
      problems(
        batch({
          ...FINISHED,
          breed: "Cornish cross",
          source: "Hatchery",
          orderedOn: day(3, 1),
          received: 26,
          deadOnArrival: 1,
          movedOutOn: day(4, 20),
          growWeeks: 8,
          processorId: id(9),
          notes: "Good batch",
        }),
      ),
    ).toEqual([]);
  });

  it("asks for a name and a whole count of chicks", () => {
    expect(problems(batch({ name: "  " }))).toEqual(["name: Name the batch"]);
    expect(problems({ ...batch(), ordered: undefined })).toEqual(["ordered: Say how many chicks"]);
    expect(problems(batch({ ordered: 0 }))).toEqual(["ordered: Say how many chicks"]);
    expect(problems(batch({ ordered: 2.5 }))).toEqual(["ordered: Whole chicks only"]);
  });

  it("keeps the days in the order they happen", () => {
    expect(problems(batch({ orderedOn: day(4, 7), arrivedOn: day(4, 6) }))).toEqual([
      "arrivedOn: Chicks arrive after they are ordered",
    ]);
    expect(problems(batch({ arrivedOn: day(4, 6), movedOutOn: day(4, 5) }))).toEqual([
      "movedOutOn: They leave the brooder after they arrive",
    ]);
    expect(problems(batch({ arrivedOn: day(4, 6), processOn: day(4, 5) }))).toEqual([
      "processOn: Processing comes after the chicks arrive and leave the brooder",
    ]);
    expect(problems(batch({ movedOutOn: day(6, 2), processOn: day(6, 1) }))).toEqual([
      "processOn: Processing comes after the chicks arrive and leave the brooder",
    ]);
    // The same day is allowed: ordered and picked up at the feed store at once.
    expect(problems(batch({ orderedOn: day(4, 6), arrivedOn: day(4, 6) }))).toEqual([]);
  });

  it("refuses more dead or more processed than came", () => {
    expect(problems(batch({ received: 26, deadOnArrival: 27 }))).toEqual([
      "deadOnArrival: More dead on arrival than arrived",
    ]);
    expect(problems(batch({ received: 26, deadOnArrival: 1, processed: 26 }))).toEqual([
      "processed: More processed than arrived alive",
    ]);
    expect(problems(batch({ received: 26, deadOnArrival: 1, processed: 25 }))).toEqual([]);
  });

  it("lets more be processed than were ordered when the box was never counted", () => {
    // A hatchery packs extras, so the order is not a ceiling.
    expect(problems(batch({ processed: 27 }))).toEqual([]);
  });

  it("refuses a dressed weight over the live weight, a weight of nothing and a cost below nothing", () => {
    expect(problems(batch({ liveWeightLb: 330, dressedWeightLb: 430 }))).toEqual([
      "dressedWeightLb: Dressed weight cannot be more than live weight",
    ]);
    expect(problems(batch({ liveWeightLb: 0 }))).toEqual([
      "liveWeightLb: A weight is more than nothing",
    ]);
    expect(problems(batch({ feedCost: { cents: -1 } }))).toEqual([
      "feedCost: A cost cannot be less than nothing",
    ]);
    expect(problems(batch({ feedCost: { cents: 0 } }))).toEqual([]);
  });

  it("holds the weeks to grow between four and twenty-six", () => {
    expect(problems(batch({ growWeeks: 3 }))).toEqual(["growWeeks: Four weeks or more"]);
    expect(problems(batch({ growWeeks: 27 }))).toEqual(["growWeeks: 26 weeks or fewer"]);
    expect(problems(batch({ growWeeks: 6 }))).toEqual([]);
  });
});

describe("birdsStarted", () => {
  it("is the order until the box is counted, then what arrived alive", () => {
    expect(birdsStarted(batch())).toBe(25);
    expect(birdsStarted(batch({ received: 26 }))).toBe(26);
    expect(birdsStarted(batch({ received: 26, deadOnArrival: 2 }))).toBe(24);
    expect(birdsStarted(batch({ deadOnArrival: 2 }))).toBe(23);
  });
});

describe("dressedYield", () => {
  it("is 77 % for 330 lb dressed off 430 lb live", () => {
    expect(Math.round((dressedYield(FINISHED) ?? 0) * 100)).toBe(77);
  });

  it("is unknown until both weights are in", () => {
    expect(dressedYield(batch({ liveWeightLb: 430 }))).toBeUndefined();
    expect(dressedYield(batch({ dressedWeightLb: 330 }))).toBeUndefined();
  });
});

describe("batchCosts", () => {
  it("adds 60, 120 and 40 and divides by the birds and the pounds", () => {
    expect(batchCosts(FINISHED)).toEqual({
      total: { cents: 22_000 },
      perBird: { cents: 880 },
      perDressedLb: { cents: 67 },
      perLiveLb: { cents: 51 },
    });
  });

  it("is nothing with no cost entered, and a total alone before the birds are back", () => {
    expect(batchCosts(batch())).toBeUndefined();
    expect(batchCosts(batch({ chickCost: fromDollars(60) }))).toEqual({ total: { cents: 6_000 } });
  });

  it("gives no rate for a divisor of nothing", () => {
    expect(batchCosts(batch({ feedCost: fromDollars(120), processed: 0 }))).toEqual({
      total: { cents: 12_000 },
    });
  });
});

describe("batchStage", () => {
  const now = new Date(2027, 4, 10, 9); // May 10, in the morning

  it("is planned with no arrival day, or one still ahead", () => {
    expect(batchStage(batch(), now)).toBe("planned");
    expect(batchStage(batch({ arrivedOn: day(5, 11) }), now)).toBe("planned");
  });

  it("is growing from the day they arrive, the processing day included", () => {
    expect(batchStage(batch({ arrivedOn: day(5, 10) }), now)).toBe("growing");
    expect(batchStage(batch({ arrivedOn: day(4, 6), processOn: day(5, 10) }), now)).toBe("growing");
  });

  it("is overdue once the processing day has gone by with no count", () => {
    expect(batchStage(batch({ arrivedOn: day(4, 6), processOn: day(5, 9) }), now)).toBe("overdue");
  });

  it("is finished when the count processed is in, whatever the days say", () => {
    expect(batchStage(batch({ processOn: day(5, 9), processed: 24 }), now)).toBe("finished");
    expect(batchStage(batch({ processed: 0 }), now)).toBe("finished");
  });
});

describe("the age and the days to go", () => {
  it("counts whole calendar days, whatever the time of day", () => {
    const late = new Date(2027, 4, 10, 23, 30);
    expect(daysUntil(day(5, 10), late)).toBe(0);
    expect(daysUntil(day(5, 11), late)).toBe(1);
    expect(daysUntil(day(5, 9), late)).toBe(-1);
  });

  it("counts the same across the day the clocks change", () => {
    // March 14, 2027 is the spring change in the United States.
    expect(daysUntil(day(3, 20), new Date(2027, 2, 10, 8))).toBe(10);
  });

  it("puts the arrival day at day 0 and has no age before it", () => {
    const arrived = batch({ arrivedOn: day(4, 6) });
    expect(batchAgeDays(arrived, day(4, 6))).toBe(0);
    expect(batchAgeDays(arrived, day(5, 10))).toBe(34);
    expect(batchAgeDays(arrived, day(4, 5))).toBeUndefined();
    expect(batchAgeDays(batch(), day(4, 6))).toBeUndefined();
  });
});

describe("batchPlan", () => {
  it("has nothing to work back from without a processing day", () => {
    expect(batchPlan(batch())).toBeUndefined();
  });

  it("works the arrival, the brooder and the feed back from the processing day", () => {
    const plan = batchPlan(batch({ processOn: day(6, 1) }));
    expect(DEFAULT_GROW_WEEKS).toBe(8);
    expect(BROODER_WEEKS).toBe(2);
    expect(FEED_LB_PER_BIRD).toBe(15);
    expect(plan).toEqual({
      weeks: 8,
      arriveOn: day(4, 6),
      arrivalWorkedBack: true,
      moveOutOn: day(4, 20),
      feedLb: 375,
    });
  });

  it("follows the weeks to grow when they are set", () => {
    const plan = batchPlan(batch({ processOn: day(6, 1), growWeeks: 6 }));
    expect(plan?.arriveOn).toEqual(day(4, 20));
    expect(plan?.moveOutOn).toEqual(day(5, 4));
  });

  it("uses an arrival day already entered, and the birds that arrived alive", () => {
    const plan = batchPlan(
      batch({ processOn: day(6, 1), arrivedOn: day(4, 10), received: 26, deadOnArrival: 1 }),
    );
    expect(plan).toMatchObject({
      arriveOn: day(4, 10),
      arrivalWorkedBack: false,
      moveOutOn: day(4, 24),
      feedLb: 375,
    });
  });
});

describe("ageAtProcessing", () => {
  it("is the days from the chicks arriving to the processing day", () => {
    expect(ageAtProcessing(batch({ arrivedOn: day(4, 6), processOn: day(6, 1) }))).toBe(56);
    expect(ageAtProcessing(batch({ arrivedOn: day(6, 1), processOn: day(6, 1) }))).toBe(0);
  });

  it("is unknown without both days, or with them the wrong way round", () => {
    expect(ageAtProcessing(batch({ arrivedOn: day(4, 6) }))).toBeUndefined();
    expect(ageAtProcessing(batch({ processOn: day(6, 1) }))).toBeUndefined();
    expect(ageAtProcessing(batch({ arrivedOn: day(6, 2), processOn: day(6, 1) }))).toBeUndefined();
  });
});

describe("meatBatchCalendarEntries", () => {
  const rows = (...batches: MeatBatch[]) =>
    meatBatchCalendarEntries(batches).map((entry) => [entry.title, entry.at, entry.detail]);

  it("puts the three days of a planned batch on the calendar, worked back when not entered", () => {
    expect(rows(batch({ processOn: day(6, 1) }))).toEqual([
      [
        "Spring broilers: chicks due",
        day(4, 6),
        "25 chicks, worked back 8 weeks from the processing day",
      ],
      ["Spring broilers: out of the brooder", day(4, 20), "About 2 weeks old"],
      ["Spring broilers: processing day", day(6, 1), "25 birds"],
    ]);
  });

  it("uses the days entered, and the birds that arrived alive", () => {
    expect(
      rows(
        batch({
          processOn: day(6, 1),
          arrivedOn: day(4, 10),
          movedOutOn: day(4, 26),
          received: 26,
          deadOnArrival: 2,
        }),
      ),
    ).toEqual([
      ["Spring broilers: chicks arrive", day(4, 10), "24 chicks"],
      ["Spring broilers: out of the brooder", day(4, 26), undefined],
      ["Spring broilers: processing day", day(6, 1), "24 birds"],
    ]);
  });

  it("has only what is known when there is no processing day to work back from", () => {
    expect(rows(batch())).toEqual([]);
    expect(rows(batch({ arrivedOn: day(4, 10) }))).toEqual([
      ["Spring broilers: chicks arrive", day(4, 10), "25 chicks"],
    ]);
  });

  it("leaves out a finished batch and a deleted one", () => {
    expect(rows(FINISHED)).toEqual([]);
    expect(rows(batch({ processOn: day(6, 1), deletedAt: day(5, 1) }))).toEqual([]);
  });

  it("gives every row its own id, on the poultry module, pointing at the batch", () => {
    const entries = meatBatchCalendarEntries([
      batch({ processOn: day(6, 1) }),
      batch({ id: id(2), name: "Fall broilers", processOn: day(9, 1) }),
    ]);
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(6);
    expect(entries.every((entry) => entry.kind === "batch_day")).toBe(true);
    expect(entries.every((entry) => entry.module === "poultry" && entry.allDay)).toBe(true);
    expect(entries[0]?.source).toEqual({ entity: "meatBatches", id: id(1) });
    expect(entries[0]?.id).toBe(`batch_day:meatBatches:${id(1)}:arrive`);
  });
});
