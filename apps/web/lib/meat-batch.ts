import { formatMoney } from "@galaxy-farm/core";
import {
  BROODER_WEEKS,
  FEED_LB_PER_BIRD,
  ageAtProcessing,
  batchAgeDays,
  batchCosts,
  batchPlan,
  batchStage,
  birdsStarted,
  daysUntil,
  dressedYield,
  type MeatBatch,
} from "@galaxy-farm/module-poultry";

/**
 * A batch of meat birds, said in words (POULTRY-R15, R16, R17).
 *
 * Pure: the screen hands in a batch, or the form's half-typed one, and this
 * only words what the poultry module works out. Nothing here is stored.
 */

/** The fields the numbers are worked from, which a half-typed form also has. */
export type BatchFigures = Pick<
  MeatBatch,
  | "ordered"
  | "orderedOn"
  | "received"
  | "deadOnArrival"
  | "arrivedOn"
  | "movedOutOn"
  | "growWeeks"
  | "processOn"
  | "processed"
  | "liveWeightLb"
  | "dressedWeightLb"
  | "chickCost"
  | "feedCost"
  | "processingCost"
>;

export interface BatchChip {
  readonly tone: "neutral" | "calm" | "danger";
  readonly label: string;
}

const number = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 1 });
const pounds = (value: number) => `${number(value)} lb`;
const percent = (fraction: number) => `${Math.round(fraction * 100)}%`;
const many = (count: number, one: string, more: string) =>
  `${number(count)} ${count === 1 ? one : more}`;

/** "Jun 1, 2027". */
export function batchDay(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** "8 weeks", "8 weeks and 3 days", "5 days". */
function weeksAndDays(days: number): string {
  const weeks = Math.floor(days / 7);
  const rest = days % 7;
  return [
    weeks === 0 ? undefined : many(weeks, "week", "weeks"),
    rest === 0 && weeks > 0 ? undefined : many(rest, "day", "days"),
  ]
    .filter((part) => part !== undefined)
    .join(" and ");
}

/** "today", "tomorrow", "in 12 days". */
function inDays(days: number): string {
  return days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
}

/** The one state a batch's row shouts: none once it is finished. */
export function batchChip(batch: BatchFigures, now: Date): BatchChip | undefined {
  const stage = batchStage(batch, now);
  if (stage === "finished") return undefined;
  if (stage === "overdue") return { tone: "danger", label: "Past its day" };
  if (stage === "planned") return { tone: "neutral", label: "Planned" };
  // Day 0 to 6 is week 1, the way a chick schedule counts.
  const age = batchAgeDays(batch, now) ?? 0;
  return { tone: "calm", label: `Week ${Math.floor(age / 7) + 1}` };
}

/**
 * The muted line under a batch's name, most useful fact first because a phone
 * cuts the end off. A finished batch leads with what it was raised for: the
 * yield and what a bird cost.
 */
export function batchLine(
  batch: BatchFigures & Pick<MeatBatch, "breed">,
  now: Date,
  /** The processor's name, when the batch names one. */
  processor?: string,
): string {
  const stage = batchStage(batch, now);
  const started = birdsStarted(batch);
  const parts: (string | undefined)[] = [];

  if (stage === "finished") {
    const processed = batch.processed ?? 0;
    const yielded = dressedYield(batch);
    const costs = batchCosts(batch);
    parts.push(
      yielded === undefined ? undefined : `${percent(yielded)} yield`,
      costs?.perBird === undefined ? undefined : `${formatMoney(costs.perBird)} a bird`,
      costs?.perDressedLb === undefined ? undefined : `${formatMoney(costs.perDressedLb)} a lb`,
      processed < started
        ? `${number(processed)} of ${number(started)} processed`
        : `${number(processed)} processed`,
      batch.dressedWeightLb === undefined ? undefined : `${pounds(batch.dressedWeightLb)} dressed`,
      batch.processOn === undefined ? undefined : batchDay(batch.processOn),
      processor,
    );
  } else if (stage === "overdue") {
    parts.push(
      batch.processOn === undefined ? undefined : `Processing day was ${batchDay(batch.processOn)}`,
      "enter the count and the weights",
      processor,
      batch.breed,
    );
  } else if (stage === "planned") {
    const plan = batchPlan(batch);
    parts.push(
      many(started, "chick", "chicks"),
      batch.arrivedOn !== undefined
        ? `arrive ${batchDay(batch.arrivedOn)}`
        : plan === undefined
          ? "no arrival day yet"
          : `due by ${batchDay(plan.arriveOn)}`,
      batch.processOn === undefined ? undefined : `processing ${batchDay(batch.processOn)}`,
      processor,
      batch.breed,
    );
  } else {
    parts.push(
      many(started, "bird", "birds"),
      batch.processOn === undefined
        ? "no processing day yet"
        : `processing ${batchDay(batch.processOn)}, ${inDays(daysUntil(batch.processOn, now))}`,
      processor,
      batch.breed,
    );
  }

  return parts.filter((part) => part !== undefined && part !== "").join(" · ");
}

/**
 * What a batch's numbers come to: the yield, the weight a bird, and the cost
 * a bird and a pound. Empty until there is something to work from.
 */
export function batchNumbers(batch: BatchFigures): string[] {
  const lines: string[] = [];

  const yielded = dressedYield(batch);
  if (yielded !== undefined) lines.push(`Dressed yield ${percent(yielded)}.`);

  const processed = batch.processed;
  if (processed !== undefined && processed > 0) {
    const each = [
      batch.liveWeightLb === undefined
        ? undefined
        : `${pounds(batch.liveWeightLb / processed)} live`,
      batch.dressedWeightLb === undefined
        ? undefined
        : `${pounds(batch.dressedWeightLb / processed)} dressed`,
    ].filter((part) => part !== undefined);
    if (each.length > 0) lines.push(`${each.join(" and ")} a bird.`);
  }

  const costs = batchCosts(batch);
  if (costs !== undefined) {
    const rates = [
      costs.perBird === undefined ? undefined : `${formatMoney(costs.perBird)} a bird`,
      costs.perDressedLb === undefined
        ? undefined
        : `${formatMoney(costs.perDressedLb)} a dressed pound`,
      costs.perLiveLb === undefined ? undefined : `${formatMoney(costs.perLiveLb)} a live pound`,
    ].filter((part) => part !== undefined);
    lines.push(
      rates.length === 0
        ? `Cost so far ${formatMoney(costs.total)}.`
        : `Cost ${formatMoney(costs.total)}: ${rates.join(", ")}.`,
    );
  }

  return lines;
}

/** True when the arrival day entered comes after the processing day. */
export function batchDaysClash(batch: Pick<BatchFigures, "arrivedOn" | "processOn">): boolean {
  return (
    batch.arrivedOn !== undefined &&
    batch.processOn !== undefined &&
    ageAtProcessing(batch) === undefined
  );
}

/**
 * The plan worked back from the processing day, as the lines still ahead:
 * when the chicks have to be here, when they leave the brooder, and the feed
 * to order. Empty with no processing day, once the processing day has gone
 * by, or once the batch is done.
 *
 * A day that has gone by is never given as something to do, and neither is
 * an arrival worked back to before the day the chicks are ordered. Once an arrival
 * day is entered it is not worked back any more, so the line says how old the
 * birds will be when they go: that is what shows the two days no longer fit,
 * after either one is changed.
 */
export function batchPlanLines(batch: BatchFigures, now: Date): string[] {
  const plan = batchPlan(batch);
  if (plan === undefined || batch.processOn === undefined || batch.processed !== undefined) {
    return [];
  }
  const ahead = (day: Date) => daysUntil(day, now) >= 0;
  if (!ahead(batch.processOn)) return [];
  if (batchDaysClash(batch)) {
    return ["The processing day is before the day the chicks arrive. Change one of them."];
  }

  const feed = `about ${pounds(plan.feedLb)} to finish them, ${FEED_LB_PER_BIRD} lb a bird.`;
  const lines: string[] = [];

  if (plan.arrivalWorkedBack && !ahead(plan.arriveOn)) {
    // Too late for the weeks asked for: say so, and give no day to act on.
    lines.push(
      `For ${plan.weeks} weeks to grow, the chicks had to be here by ${batchDay(plan.arriveOn)}. That day has gone by.`,
    );
    if (plan.feedLb > 0) lines.push(`Feed: ${feed}`);
    return lines;
  }

  if (
    plan.arrivalWorkedBack &&
    batch.orderedOn !== undefined &&
    daysUntil(plan.arriveOn, batch.orderedOn) < 0
  ) {
    // Ordered after the day they would have to come: said, with no day to act on.
    lines.push(
      `For ${plan.weeks} weeks to grow, the chicks have to be here by ${batchDay(plan.arriveOn)}. That is before the day they are ordered. Change a day or the weeks.`,
    );
    if (plan.feedLb > 0) lines.push(`Feed: ${feed}`);
    return lines;
  }

  if (plan.arrivalWorkedBack) {
    lines.push(
      `Chicks here by ${batchDay(plan.arriveOn)}, ${plan.weeks} weeks before processing. The brooder starts that day.`,
    );
  } else {
    const age = ageAtProcessing(batch);
    if (age !== undefined) {
      lines.push(`They will be ${weeksAndDays(age)} old on the processing day.`);
    }
  }
  // Two weeks in the brooder that would run past the processing day are not a plan.
  const brooderFits = daysUntil(batch.processOn, plan.moveOutOn) >= 0;
  if (batch.movedOutOn === undefined && ahead(plan.moveOutOn) && brooderFits) {
    lines.push(
      `Out of the brooder about ${batchDay(plan.moveOutOn)}, at ${BROODER_WEEKS} weeks old.`,
    );
  }
  if (plan.feedLb > 0) {
    lines.push(
      ahead(plan.arriveOn)
        ? `Order feed to be here by ${batchDay(plan.arriveOn)}: ${feed}`
        : `Feed: ${feed}`,
    );
  }
  return lines;
}

/** "1 growing · 2 finished", for beside the title. */
export function batchFacts(batches: readonly BatchFigures[], now: Date): string {
  const count = { planned: 0, growing: 0, overdue: 0, finished: 0 };
  for (const batch of batches) count[batchStage(batch, now)] += 1;
  const parts = [
    count.overdue === 0 ? undefined : `${count.overdue} past the processing day`,
    count.growing === 0 ? undefined : `${count.growing} growing`,
    count.planned === 0 ? undefined : `${count.planned} planned`,
    count.finished === 0 ? undefined : `${count.finished} finished`,
  ].filter((part) => part !== undefined);
  return parts.join(" · ");
}
