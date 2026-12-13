import { z } from "zod";

import {
  baseRecordSchema,
  daysBetween,
  ulidSchema,
  type BaseRecord,
  type Ulid,
} from "@galaxy-farm/core";

/**
 * Weights, and what they imply (spec §5.2).
 *
 * "Birth weights are the reliable ones" — everything after that is a scale in
 * a chute and an animal that would rather not be on it. Which is why the
 * derivations here all state what they assume: ADG is linear between two
 * points, and the 205-day weight is the unadjusted one.
 */

export const WEIGHT_CONTEXTS = ["birth", "weaning", "yearling", "other"] as const;
export type WeightContext = (typeof WEIGHT_CONTEXTS)[number];

export interface WeightRecord extends BaseRecord {
  readonly animalId: Ulid;
  readonly date: Date;
  readonly weightLb: number;
  readonly context: WeightContext;
  readonly notes?: string | undefined;
}

export const weightRecordSchema = baseRecordSchema.extend({
  animalId: ulidSchema,
  date: z.coerce.date(),
  weightLb: z.number().positive("A weight has to be more than zero").max(4000),
  context: z.enum(WEIGHT_CONTEXTS),
  notes: z.string().max(2000).optional(),
}) as unknown as z.ZodType<WeightRecord>;

/**
 * Average daily gain between two weights, in pounds per day.
 *
 * Undefined for two weights taken on the same day: the honest answer to "what
 * did she gain per day over zero days" is nothing at all, and returning a
 * division by zero as Infinity would render as a very impressive calf.
 */
export function averageDailyGain(
  from: Pick<WeightRecord, "date" | "weightLb">,
  to: Pick<WeightRecord, "date" | "weightLb">,
): number | undefined {
  const days = daysBetween(from.date, to.date);
  if (days <= 0) return undefined;
  return (to.weightLb - from.weightLb) / days;
}

/** One animal's weights, oldest first — the order a growth chart wants. */
export function weightsFor(records: readonly WeightRecord[], animalId: Ulid): WeightRecord[] {
  return records
    .filter((record) => record.animalId === animalId)
    .sort((left, right) => left.date.getTime() - right.date.getTime());
}

export function weightIn(
  records: readonly WeightRecord[],
  animalId: Ulid,
  context: WeightContext,
): WeightRecord | undefined {
  return weightsFor(records, animalId).find((record) => record.context === context);
}

/**
 * Unadjusted 205-day weaning weight.
 *
 * `((weaning − birth) ÷ age in days) × 205 + birth`, which is the standard
 * formula with the age-of-dam and sex adjustment factors left off. §5.2 is
 * explicit that those are a future enhancement, so this is deliberately the
 * unadjusted figure and must be labeled that way wherever it is shown —
 * quoting an unadjusted weight as an adjusted one to a buyer is a real problem,
 * not a rounding difference.
 */
export function unadjusted205DayWeight(
  birth: Pick<WeightRecord, "date" | "weightLb">,
  weaning: Pick<WeightRecord, "date" | "weightLb">,
): number | undefined {
  const ageDays = daysBetween(birth.date, weaning.date);
  if (ageDays <= 0) return undefined;
  return ((weaning.weightLb - birth.weightLb) / ageDays) * 205 + birth.weightLb;
}

/**
 * The ages at weaning an adjusted 205-day weight is worked for (CATTLE-R10;
 * the owner, Q22). Outside them the unadjusted figure stands alone.
 */
export const ADJUSTED_WEANING_AGE_DAYS = { from: 160, to: 250 } as const;

/**
 * The Beef Improvement Federation's age-of-dam additions to a 205-day weight,
 * in pounds, for a bull or steer calf and for a heifer: a young or an old cow
 * weans a lighter calf, so his weight is brought up to what a cow in her prime
 * would have weaned. Breed associations publish their own; these are the
 * federation's, and the label says "age of dam" so nobody mistakes whose.
 */
const AGE_OF_DAM_LB: readonly {
  readonly upToYears: number;
  readonly male: number;
  readonly female: number;
}[] = [
  { upToYears: 2, male: 60, female: 54 },
  { upToYears: 3, male: 40, female: 36 },
  { upToYears: 4, male: 20, female: 18 },
  { upToYears: 10, male: 0, female: 0 },
  { upToYears: Number.POSITIVE_INFINITY, male: 20, female: 18 },
];

/** Her age in whole years on the day her calf was born. */
export function damAgeAtCalving(damDob: Date, calfBorn: Date): number {
  let years = calfBorn.getFullYear() - damDob.getFullYear();
  const before =
    calfBorn.getMonth() < damDob.getMonth() ||
    (calfBorn.getMonth() === damDob.getMonth() && calfBorn.getDate() < damDob.getDate());
  if (before) years -= 1;
  return years;
}

export type Adjusted205 =
  | { readonly kind: "adjusted"; readonly weightLb: number; readonly damAgeYears: number }
  | { readonly kind: "none"; readonly reason: string };

/**
 * The 205-day weight adjusted for the age of the dam (CATTLE-R10), shown beside
 * the unadjusted one and never instead of it. Says why when it cannot be
 * worked: weaned outside 160 to 250 days, the dam's age or the calf's sex not
 * known.
 */
export function adjusted205DayWeight(
  birth: Pick<WeightRecord, "date" | "weightLb">,
  weaning: Pick<WeightRecord, "date" | "weightLb">,
  calfSex: "male" | "female" | "steer" | "unknown",
  damAgeYears: number | undefined,
): Adjusted205 {
  const ageDays = daysBetween(birth.date, weaning.date);
  const unadjusted = unadjusted205DayWeight(birth, weaning);
  if (unadjusted === undefined) return { kind: "none", reason: "Weaned before the birth weight" };
  if (ageDays < ADJUSTED_WEANING_AGE_DAYS.from || ageDays > ADJUSTED_WEANING_AGE_DAYS.to) {
    return {
      kind: "none",
      reason: `Weaned at ${ageDays} days; adjusted only from ${ADJUSTED_WEANING_AGE_DAYS.from} to ${ADJUSTED_WEANING_AGE_DAYS.to}`,
    };
  }
  if (calfSex === "unknown") return { kind: "none", reason: "Adjusted needs the calf's sex" };
  if (damAgeYears === undefined) {
    return { kind: "none", reason: "Adjusted needs the dam's birth date" };
  }
  // A dam born after her calf is a mistyped date, not a young cow.
  if (damAgeYears < 0) return { kind: "none", reason: "Check the dam's birth date" };
  const row = AGE_OF_DAM_LB.find((entry) => damAgeYears <= entry.upToYears);
  const add = row === undefined ? 0 : calfSex === "female" ? row.female : row.male;
  return { kind: "adjusted", weightLb: unadjusted + add, damAgeYears };
}

/**
 * ADG across an animal's whole recorded history.
 *
 * First to last, not an average of the intervals: the intervals are unevenly
 * spaced, so averaging them would weight a fortnight between two chute visits
 * the same as the six months either side of it.
 */
export function lifetimeGain(records: readonly WeightRecord[], animalId: Ulid): number | undefined {
  const weights = weightsFor(records, animalId);
  const first = weights[0];
  const last = weights[weights.length - 1];
  if (first === undefined || last === undefined || first === last) return undefined;
  return averageDailyGain(first, last);
}

/**
 * A weight this far below the one before it is confirmed before it is saved.
 *
 * A fifth of the animal's last weight. A cow does not lose 500 lb between
 * Tuesday and Friday, so a drop that large is far more likely to be a mistyped
 * digit or the wrong animal than a fact, and it is the one worth a second look.
 */
export const LARGE_WEIGHT_DROP_SHARE = 0.2;

/**
 * The record a new or edited weight is compared against: the latest one for the
 * animal on or before `on`, leaving out the record being edited.
 */
export function weightBefore(
  records: readonly WeightRecord[],
  animalId: Ulid,
  on: Date,
  excludeId?: Ulid,
): WeightRecord | undefined {
  let latest: WeightRecord | undefined;
  for (const record of records) {
    if (record.animalId !== animalId || record.id === excludeId) continue;
    if (record.date.getTime() > on.getTime()) continue;
    if (latest === undefined || record.date.getTime() >= latest.date.getTime()) latest = record;
  }
  return latest;
}

/**
 * Whether `weightLb` is a large drop from `previous`, and by how much.
 * Undefined when it is not a drop worth confirming.
 */
export function largeWeightDrop(
  previous: Pick<WeightRecord, "weightLb"> | undefined,
  weightLb: number,
): { readonly share: number } | undefined {
  if (previous === undefined || previous.weightLb <= 0) return undefined;
  const share = (previous.weightLb - weightLb) / previous.weightLb;
  return share > LARGE_WEIGHT_DROP_SHARE ? { share } : undefined;
}
