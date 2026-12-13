import { z } from "zod";

import { baseRecordSchema, ulidSchema, type BaseRecord, type Ulid } from "@galaxy-farm/core";

/**
 * Chickens, and eventually quail (spec §5.4).
 *
 * §5.4 is explicit that quail "is a dropdown value, not a new module" — one
 * flock entity, a species field, and no second set of screens.
 *
 * Headcount is maintained by an adjustment log rather than being a number
 * somebody edits. §4.5: "flock headcount via its adjustment log … the log
 * entries carry the CRUD and the total re-derives". The reason is that "we
 * lost four to something last Tuesday" is the fact worth keeping; a headcount
 * that silently dropped from 18 to 14 records nothing at all.
 */

export const FLOCK_SPECIES = ["chicken", "quail"] as const;
export type FlockSpecies = (typeof FLOCK_SPECIES)[number];

export const ADJUSTMENT_REASONS = [
  "added",
  "died",
  "predator",
  "culled",
  "sold",
  "hatched",
  "moved",
  "processed",
] as const;
export type AdjustmentReason = (typeof ADJUSTMENT_REASONS)[number];

/** Which way each reason moves the count. */
export const ADJUSTMENT_DIRECTION: Readonly<Record<AdjustmentReason, 1 | -1>> = {
  added: 1,
  hatched: 1,
  died: -1,
  predator: -1,
  culled: -1,
  sold: -1,
  // Out of this flock; the flock it went to counts it in (POULTRY-R5).
  moved: -1,
  processed: -1,
};

/** Reasons that are not losses: birds that went on purpose, alive or to the table. */
const NOT_A_LOSS: ReadonlySet<AdjustmentReason> = new Set(["moved", "processed"]);

/** What the flock is kept for (POULTRY-R1). Meat birds raised for one day live under Meat birds. */
export const FLOCK_PURPOSES = ["laying", "meat"] as const;
export type FlockPurpose = (typeof FLOCK_PURPOSES)[number];

/**
 * A chick-level temperature in the brooder (POULTRY-R10), read once a day.
 * Read off a thermometer at the chicks' height, not the lamp's.
 */
export interface BrooderReading {
  readonly id: Ulid;
  readonly takenOn: Date;
  /** Degrees Fahrenheit at chick level. */
  readonly degreesF: number;
  readonly notes?: string | undefined;
}

export const MAX_BROODER_READINGS = 120;

export const brooderReadingSchema = z.object({
  id: ulidSchema,
  takenOn: z.coerce.date(),
  degreesF: z
    .number()
    .min(40, "That is colder than a brooder runs. Check the thermometer")
    .max(120, "That is hotter than a brooder runs. Check the thermometer"),
  notes: z.string().max(500).optional(),
});

export const brooderReadingsSchema = z
  .array(brooderReadingSchema)
  .max(
    MAX_BROODER_READINGS,
    `The brooder log is full at ${MAX_BROODER_READINGS} readings. Take off old ones first.`,
  )
  .refine((list) => new Set(list.map((entry) => entry.id)).size === list.length, {
    message: "The same reading is listed twice",
  });

/**
 * A medicine given to the whole flock (POULTRY-R12): wormer in the water, an
 * antibiotic from the vet. Kept on the flock, because a flock is treated as
 * one, and the days its eggs are held after it come off the label.
 */
export interface FlockMedicine {
  readonly id: Ulid;
  readonly givenOn: Date;
  /** The name on the bottle. */
  readonly product: string;
  readonly lotNumber?: string | undefined;
  /**
   * Days the eggs are held after it, from the label. Undefined when the label
   * names none, which is not the same as zero days.
   */
  readonly eggWithdrawalDays?: number | undefined;
  readonly notes?: string | undefined;
}

export const MAX_FLOCK_MEDICINES = 200;

export const flockMedicineSchema = z.object({
  id: ulidSchema,
  givenOn: z.coerce.date(),
  product: z.string().trim().min(1, "Say what was given, the name on the bottle").max(120),
  lotNumber: z.string().max(60).optional(),
  eggWithdrawalDays: z
    .number()
    .int("Whole days, as the label gives them")
    .min(0, "Days cannot be less than zero")
    .max(365, "That is more than a year. Check the label")
    .optional(),
  notes: z.string().max(1000).optional(),
});

export const flockMedicinesSchema = z
  .array(flockMedicineSchema)
  .max(MAX_FLOCK_MEDICINES)
  .refine((list) => new Set(list.map((entry) => entry.id)).size === list.length, {
    message: "The same medicine entry is listed twice",
  });

/** The list with this entry added, or changed if it is already there. Newest first. */
export function withMedicine(
  list: readonly FlockMedicine[] | undefined,
  next: FlockMedicine,
): FlockMedicine[] {
  return [...(list ?? []).filter((entry) => entry.id !== next.id), next].sort(
    (a, b) => new Date(b.givenOn).getTime() - new Date(a.givenOn).getTime(),
  );
}

export function withoutMedicine(
  list: readonly FlockMedicine[] | undefined,
  id: Ulid,
): FlockMedicine[] {
  return (list ?? []).filter((entry) => entry.id !== id);
}

export interface Flock extends BaseRecord {
  readonly name: string;
  readonly species: FlockSpecies;
  /** The coop, as a Zone. */
  readonly zoneId?: Ulid | undefined;
  readonly breedMix?: string | undefined;
  /** Count when the flock was first recorded; adjustments move it from there. */
  readonly openingCount: number;
  readonly active: boolean;
  readonly notes?: string | undefined;
  /** Medicine given to the flock, newest first. */
  readonly medicines?: readonly FlockMedicine[] | undefined;
  /** What the flock is kept for (POULTRY-R1). */
  readonly purpose?: FlockPurpose | undefined;
  /** The day the birds came, and where from (POULTRY-R1, R11). */
  readonly arrivedOn?: Date | undefined;
  readonly source?: string | undefined;
  /** Chicks in the box, dead ones included (POULTRY-R11). The same names as a meat batch. */
  readonly received?: number | undefined;
  /** Counted the day they arrive: a hatchery claim needs it. */
  readonly deadOnArrival?: number | undefined;
  /** The day set to switch from starter or grower to layer feed (POULTRY-R9). */
  readonly layerFeedOn?: Date | undefined;
  /** The day it was done; the reminder stops. */
  readonly layerFeedStartedOn?: Date | undefined;
  /** Chick-level temperatures in the brooder, newest first (POULTRY-R10). */
  readonly brooderReadings?: readonly BrooderReading[] | undefined;
}

export const flockSchema = baseRecordSchema
  .extend({
    name: z.string().min(1, "A flock needs a name").max(120),
    species: z.enum(FLOCK_SPECIES),
    zoneId: ulidSchema.optional(),
    breedMix: z.string().max(500).optional(),
    openingCount: z.number().int().min(0),
    active: z.boolean(),
    notes: z.string().max(2000).optional(),
    medicines: flockMedicinesSchema.optional(),
    purpose: z.enum(FLOCK_PURPOSES).optional(),
    arrivedOn: z.coerce.date().optional(),
    source: z.string().max(200).optional(),
    received: z.number().int().min(0).max(100000).optional(),
    deadOnArrival: z.number().int().min(0).max(100000).optional(),
    layerFeedOn: z.coerce.date().optional(),
    layerFeedStartedOn: z.coerce.date().optional(),
    brooderReadings: brooderReadingsSchema.optional(),
  })
  .refine(
    (flock) =>
      flock.deadOnArrival === undefined ||
      flock.received === undefined ||
      flock.deadOnArrival <= flock.received,
    { message: "More dead on arrival than came in the box", path: ["deadOnArrival"] },
  ) as unknown as z.ZodType<Flock>;

/** The list with this reading added, or changed if it is already there. Newest first. */
export function withBrooderReading(
  list: readonly BrooderReading[] | undefined,
  next: BrooderReading,
): BrooderReading[] {
  return [...(list ?? []).filter((entry) => entry.id !== next.id), next].sort(
    (a, b) => new Date(b.takenOn).getTime() - new Date(a.takenOn).getTime(),
  );
}

export function withoutBrooderReading(
  list: readonly BrooderReading[] | undefined,
  id: Ulid,
): BrooderReading[] {
  return (list ?? []).filter((entry) => entry.id !== id);
}

export interface FlockAdjustment extends BaseRecord {
  readonly flockId: Ulid;
  readonly reason: AdjustmentReason;
  readonly quantity: number;
  readonly occurredOn: Date;
  readonly notes?: string | undefined;
  /** For "moved": the flock the birds went to, which counts them in. */
  readonly toFlockId?: Ulid | undefined;
}

export const flockAdjustmentSchema = baseRecordSchema
  .extend({
    flockId: ulidSchema,
    reason: z.enum(ADJUSTMENT_REASONS),
    quantity: z.number().int().positive("Say how many"),
    occurredOn: z.coerce.date(),
    notes: z.string().max(1000).optional(),
    toFlockId: ulidSchema.optional(),
  })
  .refine((entry) => entry.reason !== "moved" || entry.toFlockId !== undefined, {
    message: "Say which flock they went to",
    path: ["toFlockId"],
  })
  .refine((entry) => entry.toFlockId !== entry.flockId, {
    message: "They cannot move to the flock they are in",
    path: ["toFlockId"],
  }) as unknown as z.ZodType<FlockAdjustment>;

type Movement = Pick<FlockAdjustment, "flockId" | "reason" | "quantity" | "occurredOn"> & {
  readonly toFlockId?: Ulid | undefined;
};

/**
 * What an entry does to one flock's count: its own entries by their reason,
 * and birds moved in from another flock as a gain. Zero for anything else.
 */
export function countChange(flockId: Ulid, entry: Movement): number {
  if (entry.flockId === flockId) return ADJUSTMENT_DIRECTION[entry.reason] * entry.quantity;
  if (entry.reason === "moved" && entry.toFlockId === flockId) return entry.quantity;
  return 0;
}

/** Whether an entry touches this flock's count at all. */
export function touchesFlock(flockId: Ulid, entry: Movement): boolean {
  return countChange(flockId, entry) !== 0;
}

/**
 * Headcount as of a date.
 *
 * Answering "as of" rather than only "now" is what makes the log worth
 * keeping: eggs per bird for last April needs April's headcount, not today's.
 */
export function headCountOn(
  flock: Pick<Flock, "id" | "openingCount">,
  adjustments: readonly FlockAdjustment[],
  at: Date,
): number {
  return adjustments
    .filter((entry) => entry.occurredOn <= at)
    .reduce((count, entry) => count + countChange(flock.id, entry), flock.openingCount);
}

/**
 * Every bird on the property as of a date.
 *
 * Retired flocks are left out: a flock that has been switched off is one whose
 * birds are gone, and counting them would put birds in the feed demand and in
 * the eggs-per-bird figure that nobody is feeding or collecting from.
 */
export function totalBirdsOn(
  flocks: readonly Flock[],
  adjustments: readonly FlockAdjustment[],
  at: Date,
): number {
  return flocks
    .filter((flock) => flock.active)
    .reduce((birds, flock) => birds + headCountOn(flock, adjustments, at), 0);
}

/** Losses over a window, which is the number that says whether to fix a fence. */
export function lossesIn(
  flockId: Ulid,
  adjustments: readonly FlockAdjustment[],
  window: { from: Date; to: Date },
): Map<AdjustmentReason, number> {
  const losses = new Map<AdjustmentReason, number>();

  for (const entry of adjustments) {
    if (entry.flockId !== flockId) continue;
    if (entry.occurredOn < window.from || entry.occurredOn > window.to) continue;
    if (ADJUSTMENT_DIRECTION[entry.reason] > 0 || NOT_A_LOSS.has(entry.reason)) continue;
    losses.set(entry.reason, (losses.get(entry.reason) ?? 0) + entry.quantity);
  }

  return losses;
}

/**
 * The first point at which the running count would be below zero, or
 * undefined when the log holds.
 *
 * Walks the entries in the order they happened, so a loss back-dated before a
 * gain is still caught. On the same day, gains count before losses: a bird
 * added and lost on one day is a bird that was there.
 */
export function headCountShortfall(
  flock: Pick<Flock, "id" | "openingCount">,
  adjustments: readonly Movement[],
): { readonly on: Date; readonly count: number } | undefined {
  const entries = adjustments
    .filter((entry) => touchesFlock(flock.id, entry))
    .sort(
      (left, right) =>
        left.occurredOn.getTime() - right.occurredOn.getTime() ||
        Math.sign(countChange(flock.id, right)) - Math.sign(countChange(flock.id, left)),
    );

  let count = flock.openingCount;
  for (const entry of entries) {
    count += countChange(flock.id, entry);
    if (count < 0) return { on: entry.occurredOn, count };
  }
  return undefined;
}

/**
 * Why a new or edited entry cannot be written, or undefined when it can.
 *
 * Only refuses when this entry is the one that takes the count below zero. A
 * log that was already short before it (entered earlier, before this check
 * existed) does not block an unrelated entry from being recorded.
 *
 * `available` is the count on the entry's day before it, so the message can
 * say what the flock actually had.
 */
export function headCountRefusal(
  flock: Pick<Flock, "id" | "openingCount">,
  adjustments: readonly FlockAdjustment[],
  entry: Pick<FlockAdjustment, "id" | "flockId" | "reason" | "quantity" | "occurredOn"> & {
    readonly toFlockId?: Ulid | undefined;
  },
): { readonly available: number } | undefined {
  const others = adjustments.filter((existing) => existing.id !== entry.id);
  if (headCountShortfall(flock, [...others, entry]) === undefined) return undefined;
  if (headCountShortfall(flock, others) !== undefined) return undefined;

  return { available: headCountOn(flock, others, entry.occurredOn) };
}
