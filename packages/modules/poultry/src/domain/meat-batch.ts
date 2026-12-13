import { z } from "zod";

import {
  addCalendarDays,
  baseRecordSchema,
  daysBetween,
  divideMoney,
  moneySchema,
  projectedId,
  startOfDay,
  sumMoney,
  ulidSchema,
  type BaseRecord,
  type CalendarEntry,
  type Money,
  type Ulid,
} from "@galaxy-farm/core";

/**
 * A batch of meat birds (POULTRY-R15, R16, R17).
 *
 * One record for the whole run: the chick order, the day they arrived, the day
 * they left the brooder, the processing day, and what came back from the
 * processor. It is filled in at three moments weeks apart, so nearly every
 * field is optional and a date in the future is a plan until the day comes.
 *
 * It is its own record and not a flock. A flock is a standing headcount with
 * an adjustment log and eggs; a batch starts, ends on a known day and is read
 * afterwards for two numbers, the yield and what a bird cost.
 *
 * Weights are for the whole batch, in pounds, the way a processor's ticket
 * gives them. Yield, cost per bird and cost per pound are worked out and never
 * stored, so correcting a weight corrects all three.
 *
 * The owner, 2026-12-10: no processing plan yet, assume a processor. So this
 * records who processed them and what came back, and holds no on-farm
 * slaughter rules.
 */
export interface MeatBatch extends BaseRecord {
  /** What it is called in a list: "Spring broilers". */
  readonly name: string;
  readonly breed?: string | undefined;
  /** Where the chicks came from: the hatchery or the feed store. */
  readonly source?: string | undefined;
  readonly orderedOn?: Date | undefined;
  /** Chicks ordered. */
  readonly ordered: number;
  /** The day the chicks arrive, which is the day brooding starts. */
  readonly arrivedOn?: Date | undefined;
  /** Chicks in the box, dead ones included. */
  readonly received?: number | undefined;
  /** Counted the day they arrive: a hatchery claim needs it. */
  readonly deadOnArrival?: number | undefined;
  /** The day they leave the brooder for the pen. */
  readonly movedOutOn?: Date | undefined;
  /** Weeks from chick to processing, for working the plan back. */
  readonly growWeeks?: number | undefined;
  /** The processing day: booked ahead, then the day it happened. */
  readonly processOn?: Date | undefined;
  /** Contact: the processor. */
  readonly processorId?: Ulid | undefined;
  /** Birds processed. Setting it is what finishes the batch. */
  readonly processed?: number | undefined;
  /** Live weight of the whole batch, in pounds. */
  readonly liveWeightLb?: number | undefined;
  /** Dressed weight of the whole batch, in pounds. */
  readonly dressedWeightLb?: number | undefined;
  readonly chickCost?: Money | undefined;
  readonly feedCost?: Money | undefined;
  readonly processingCost?: Money | undefined;
  readonly notes?: string | undefined;
}

/** The planning figures, and where they were read. */
export const MEAT_BIRD_SOURCE = {
  label: "A quick guide to raising pastured broilers",
  from: "Penn State Extension",
  href: "https://extension.psu.edu/a-quick-guide-to-raising-pastured-broilers",
} as const;

/** "Harvesting these birds between 6-8 weeks of age": the late end, so the chicks are not late. */
export const DEFAULT_GROW_WEEKS = 8;
/** "Approximately two weeks in the brooder until they start to develop feathers." */
export const BROODER_WEEKS = 2;
/** "About 15 lbs/bird of feed to reach harvest weight." */
export const FEED_LB_PER_BIRD = 15;

const costSchema = moneySchema.refine((value) => value.cents >= 0, {
  message: "A cost cannot be less than nothing",
});

/** True when both days are known and the first is after the second. */
function after(first: Date | undefined, second: Date | undefined): boolean {
  return first !== undefined && second !== undefined && first.getTime() > second.getTime();
}

export const meatBatchSchema = baseRecordSchema
  .extend({
    name: z.string().trim().min(1, "Name the batch").max(120),
    breed: z.string().max(120).optional(),
    source: z.string().max(160).optional(),
    orderedOn: z.coerce.date().optional(),
    ordered: z
      .number({ required_error: "Say how many chicks", invalid_type_error: "Say how many chicks" })
      .int("Whole chicks only")
      .positive("Say how many chicks")
      .max(100_000, "That is more chicks than a batch holds"),
    arrivedOn: z.coerce.date().optional(),
    received: z.number().int("Whole chicks only").min(0).max(100_000).optional(),
    deadOnArrival: z.number().int("Whole chicks only").min(0).max(100_000).optional(),
    movedOutOn: z.coerce.date().optional(),
    growWeeks: z
      .number()
      .int("Whole weeks only")
      .min(4, "Four weeks or more")
      .max(26, "26 weeks or fewer")
      .optional(),
    processOn: z.coerce.date().optional(),
    processorId: ulidSchema.optional(),
    processed: z.number().int("Whole birds only").min(0).max(100_000).optional(),
    liveWeightLb: z.number().positive("A weight is more than nothing").optional(),
    dressedWeightLb: z.number().positive("A weight is more than nothing").optional(),
    chickCost: costSchema.optional(),
    feedCost: costSchema.optional(),
    processingCost: costSchema.optional(),
    notes: z.string().max(2000).optional(),
  })
  .refine((batch) => !after(batch.orderedOn, batch.arrivedOn), {
    message: "Chicks arrive after they are ordered",
    path: ["arrivedOn"],
  })
  .refine((batch) => !after(batch.arrivedOn, batch.movedOutOn), {
    message: "They leave the brooder after they arrive",
    path: ["movedOutOn"],
  })
  .refine(
    (batch) =>
      !after(batch.arrivedOn, batch.processOn) && !after(batch.movedOutOn, batch.processOn),
    {
      message: "Processing comes after the chicks arrive and leave the brooder",
      path: ["processOn"],
    },
  )
  .refine((batch) => (batch.deadOnArrival ?? 0) <= (batch.received ?? batch.ordered), {
    message: "More dead on arrival than arrived",
    path: ["deadOnArrival"],
  })
  .refine(
    // Only against a counted box: a hatchery packs extras, so the order alone
    // is not a ceiling.
    (batch) =>
      batch.processed === undefined ||
      batch.received === undefined ||
      batch.processed <= batch.received - (batch.deadOnArrival ?? 0),
    { message: "More processed than arrived alive", path: ["processed"] },
  )
  .refine(
    (batch) =>
      batch.liveWeightLb === undefined ||
      batch.dressedWeightLb === undefined ||
      batch.dressedWeightLb <= batch.liveWeightLb,
    // Heavier dressed than alive is the two numbers swapped, and it would
    // print a yield over 100 %.
    { message: "Dressed weight cannot be more than live weight", path: ["dressedWeightLb"] },
  ) as unknown as z.ZodType<MeatBatch>;

/** Birds the batch started with: what arrived alive, or the order until they are counted. */
export function birdsStarted(
  batch: Pick<MeatBatch, "ordered" | "received" | "deadOnArrival">,
): number {
  return Math.max(0, (batch.received ?? batch.ordered) - (batch.deadOnArrival ?? 0));
}

/** Dressed weight over live weight, as a fraction. Undefined until both are weighed. */
export function dressedYield(
  batch: Pick<MeatBatch, "liveWeightLb" | "dressedWeightLb">,
): number | undefined {
  const { liveWeightLb: live, dressedWeightLb: dressed } = batch;
  if (live === undefined || dressed === undefined || live <= 0) return undefined;
  return dressed / live;
}

export interface BatchCosts {
  /** Chicks, feed and processing, whichever were entered. */
  readonly total: Money;
  /** Per bird processed. */
  readonly perBird?: Money;
  readonly perDressedLb?: Money;
  readonly perLiveLb?: Money;
}

/**
 * What the batch cost, and what that comes to a bird and a pound (POULTRY-R16).
 *
 * Undefined when no cost was entered. Each rate appears only when its divisor
 * is known and more than nothing: a bird is a bird processed, because that is
 * the one that reaches the freezer.
 */
export function batchCosts(
  batch: Pick<
    MeatBatch,
    "chickCost" | "feedCost" | "processingCost" | "processed" | "liveWeightLb" | "dressedWeightLb"
  >,
): BatchCosts | undefined {
  const entered = [batch.chickCost, batch.feedCost, batch.processingCost].filter(
    (cost): cost is Money => cost !== undefined,
  );
  if (entered.length === 0) return undefined;

  const total = sumMoney(entered);
  const over = (divisor: number | undefined) =>
    divisor === undefined || divisor <= 0 ? undefined : divideMoney(total, divisor);
  const perBird = over(batch.processed);
  const perDressedLb = over(batch.dressedWeightLb);
  const perLiveLb = over(batch.liveWeightLb);

  return {
    total,
    ...(perBird === undefined ? {} : { perBird }),
    ...(perDressedLb === undefined ? {} : { perDressedLb }),
    ...(perLiveLb === undefined ? {} : { perLiveLb }),
  };
}

/**
 * Where a batch stands.
 *
 * - `finished`: the count processed is in.
 * - `overdue`: the processing day has gone by and no count was entered.
 * - `planned`: the chicks have not arrived, or no arrival day is set.
 * - `growing`: they are here and the processing day has not passed.
 */
export type MeatBatchStage = "planned" | "growing" | "overdue" | "finished";

export function batchStage(
  batch: Pick<MeatBatch, "arrivedOn" | "processOn" | "processed">,
  now: Date,
): MeatBatchStage {
  if (batch.processed !== undefined) return "finished";
  const today = startOfDay(now);
  if (batch.processOn !== undefined && startOfDay(batch.processOn) < today) return "overdue";
  if (batch.arrivedOn === undefined || startOfDay(batch.arrivedOn) > today) return "planned";
  return "growing";
}

/** Whole calendar days from one day to another: 0 on the same day, negative when it is past. */
export function daysUntil(day: Date, now: Date): number {
  return daysBetween(startOfDay(now), startOfDay(day));
}

/**
 * How old the birds are on a day, in whole days since they arrived. Chicks
 * ship as day-olds, so the arrival day is day 0. Undefined before they arrive.
 */
export function batchAgeDays(batch: Pick<MeatBatch, "arrivedOn">, on: Date): number | undefined {
  if (batch.arrivedOn === undefined) return undefined;
  const days = daysUntil(on, batch.arrivedOn);
  return days < 0 ? undefined : days;
}

/**
 * How old the birds are on the processing day, in whole days. Undefined until
 * both days are set. It is what shows that an arrival day and a processing
 * day no longer fit each other.
 */
export function ageAtProcessing(
  batch: Pick<MeatBatch, "arrivedOn" | "processOn">,
): number | undefined {
  if (batch.arrivedOn === undefined || batch.processOn === undefined) return undefined;
  const days = daysUntil(batch.processOn, batch.arrivedOn);
  return days < 0 ? undefined : days;
}

export interface BatchPlan {
  /** Weeks from chick to processing the plan was worked with. */
  readonly weeks: number;
  /** The day the chicks arrive: the one entered, or worked back from processing. */
  readonly arriveOn: Date;
  /** True when `arriveOn` was worked back and not entered. */
  readonly arrivalWorkedBack: boolean;
  /** The day they are due out of the brooder. */
  readonly moveOutOn: Date;
  /** Feed to have on hand when they arrive, for the whole batch to finish. */
  readonly feedLb: number;
}

/**
 * The plan worked back from the processing day (POULTRY-R17).
 *
 * The processor is booked first, so everything hangs off that day: the chicks
 * arrive the grow-out weeks before it, leave the brooder two weeks after they
 * arrive, and the feed has to be on hand the day they come. An arrival day
 * already entered is used as it stands.
 */
export function batchPlan(
  batch: Pick<
    MeatBatch,
    "processOn" | "growWeeks" | "arrivedOn" | "ordered" | "received" | "deadOnArrival"
  >,
): BatchPlan | undefined {
  if (batch.processOn === undefined) return undefined;
  const weeks = batch.growWeeks ?? DEFAULT_GROW_WEEKS;
  const arriveOn = batch.arrivedOn ?? addCalendarDays(batch.processOn, -weeks * 7);
  return {
    weeks,
    arriveOn,
    arrivalWorkedBack: batch.arrivedOn === undefined,
    moveOutOn: addCalendarDays(arriveOn, BROODER_WEEKS * 7),
    feedLb: birdsStarted(batch) * FEED_LB_PER_BIRD,
  };
}

/**
 * A batch's days on the one calendar (spec §6): the chicks arriving, the day
 * they leave the brooder, and the processing day. A day that was not entered
 * is the one worked back from the processing day, and says so. A finished
 * batch has no rows: its days are on the record.
 *
 * These are calendar rows only. They are not on the due list, so nothing is
 * counted down on Today and no notice goes out for them.
 */
export function meatBatchCalendarEntries(batches: readonly MeatBatch[]): CalendarEntry[] {
  const entries: CalendarEntry[] = [];
  for (const batch of batches) {
    if (batch.deletedAt !== undefined || batch.processed !== undefined) continue;
    const row = (key: string, title: string, at: Date, detail?: string): CalendarEntry => ({
      id: `${projectedId("batch_day", "meatBatches", batch.id)}:${key}`,
      kind: "batch_day",
      module: "poultry",
      title: `${batch.name}: ${title}`,
      ...(detail === undefined ? {} : { detail }),
      at,
      allDay: true,
      source: { entity: "meatBatches", id: batch.id },
    });
    const plan = batchPlan(batch);
    const birds = birdsStarted(batch);

    if (batch.arrivedOn !== undefined) {
      entries.push(row("arrive", "chicks arrive", batch.arrivedOn, `${birds} chicks`));
    } else if (plan !== undefined) {
      entries.push(
        row(
          "arrive",
          "chicks due",
          plan.arriveOn,
          `${birds} chicks, worked back ${plan.weeks} weeks from the processing day`,
        ),
      );
    }

    if (batch.movedOutOn !== undefined) {
      entries.push(row("brooder", "out of the brooder", batch.movedOutOn));
    } else if (plan !== undefined) {
      entries.push(
        row("brooder", "out of the brooder", plan.moveOutOn, `About ${BROODER_WEEKS} weeks old`),
      );
    }

    if (batch.processOn !== undefined) {
      entries.push(row("process", "processing day", batch.processOn, `${birds} birds`));
    }
  }
  return entries;
}
