import { z } from "zod";

import {
  addDays,
  baseRecordSchema,
  moneySchema,
  quantitySchema,
  ulidSchema,
  type BaseRecord,
  type Money,
  type Quantity,
  type Ulid,
} from "@galaxy-farm/core";

/**
 * Health, and the withdrawal clock (spec §5.2).
 *
 * The withdrawal end date is the one derived value in this app with a legal
 * edge to it: an animal treated with a product carrying a withdrawal period
 * must not enter the food chain until it passes. §5.2 calls for "a hard flag
 * on the animal until it passes (critical for beef)", and that flag is
 * computed here rather than stored, so correcting a treatment date moves the
 * clearance date with it.
 */

export const HEALTH_RECORD_TYPES = [
  "vaccination",
  "treatment",
  "exam",
  "injury",
  "deworming",
] as const;

/**
 * Visits only a horse has: the farrier's trim and shoes, the dentist's float.
 * Kept apart from `HEALTH_RECORD_TYPES` so cattle and pets are not offered
 * them; a horse's page offers both lists.
 */
export const HORSE_HEALTH_RECORD_TYPES = ["farrier", "dental"] as const;

/** Every type a health record can carry; what the record's schema accepts. */
export const ALL_HEALTH_RECORD_TYPES = [
  ...HEALTH_RECORD_TYPES,
  ...HORSE_HEALTH_RECORD_TYPES,
] as const;
export type HealthRecordType = (typeof ALL_HEALTH_RECORD_TYPES)[number];

/**
 * The entries that give the animal something out of a bottle. These must name
 * it (CATTLE-R7): a treatment with no product cannot be checked against a
 * label, a residue question or a recall. An exam, an injury, a trim or a
 * float gives nothing, so it needs none.
 */
export const PRODUCT_HEALTH_RECORD_TYPES: readonly HealthRecordType[] = [
  "vaccination",
  "treatment",
  "deworming",
];

/** Does an entry of this type have to say what was given? */
export function needsProduct(type: HealthRecordType): boolean {
  return PRODUCT_HEALTH_RECORD_TYPES.includes(type);
}

export const ROUTES = [
  "subcutaneous",
  "intramuscular",
  "intravenous",
  "oral",
  "topical",
  "intranasal",
] as const;
export type AdministrationRoute = (typeof ROUTES)[number];

/**
 * What a worming dose is against (PETS-R9). A flea and tick chew and a
 * heartworm chew run on separate clocks, so a dose of one must not answer the
 * reminder for the other.
 */
export const PARASITES = ["heartworm", "flea_tick", "intestinal"] as const;
export type Parasite = (typeof PARASITES)[number];

/** The heartworm test an exam can carry (PETS-R10). */
export const HEARTWORM_RESULTS = ["negative", "positive"] as const;
export type HeartwormResult = (typeof HEARTWORM_RESULTS)[number];

export interface HealthRecord extends BaseRecord {
  readonly animalId: Ulid;
  readonly type: HealthRecordType;
  readonly date: Date;
  readonly product?: string | undefined;
  /**
   * The lot on the bottle, copied at the time of treatment like the withdrawal
   * days: the bottle is used up and deleted long before a recall asks.
   */
  readonly lotNumber?: string | undefined;
  /** The stock this drew from, so on-hand decrements and cost is known. */
  readonly medInventoryId?: Ulid | undefined;
  readonly dose?: Quantity | undefined;
  readonly route?: AdministrationRoute | undefined;
  /** Free text: "Kaitlyn", "Dr. Reyes" — not every hand is a user account. */
  readonly administeredBy?: string | undefined;
  /** Contact, for the vet who came out. */
  readonly vetContactId?: Ulid | undefined;
  readonly cost?: Money | undefined;
  /**
   * Copied from the product at the time of treatment, not read through to the
   * inventory record. A label change next year must not silently move a
   * clearance date that somebody already sold an animal against.
   */
  readonly withdrawalDays?: number | undefined;
  /** Scheduled second shot, for a vaccination that needs one. */
  readonly boosterDueOn?: Date | undefined;
  /** On a worming dose: what it is against. */
  readonly parasite?: Parasite | undefined;
  /** On an exam: the heartworm test, when one was run. */
  readonly heartwormTest?: HeartwormResult | undefined;
  readonly notes?: string | undefined;
}

export const healthRecordSchema = baseRecordSchema
  .extend({
    animalId: ulidSchema,
    type: z.enum(ALL_HEALTH_RECORD_TYPES),
    date: z.coerce.date(),
    product: z.string().max(160).optional(),
    lotNumber: z.string().max(80).optional(),
    medInventoryId: ulidSchema.optional(),
    dose: quantitySchema.optional(),
    route: z.enum(ROUTES).optional(),
    administeredBy: z.string().max(120).optional(),
    vetContactId: ulidSchema.optional(),
    cost: moneySchema.optional(),
    withdrawalDays: z.number().int().min(0).max(365).optional(),
    boosterDueOn: z.coerce.date().optional(),
    parasite: z.enum(PARASITES).optional(),
    heartwormTest: z.enum(HEARTWORM_RESULTS).optional(),
    notes: z.string().max(5000).optional(),
  })
  .refine((record) => record.parasite === undefined || record.type === "deworming", {
    message: "Only a worming dose says what it is against",
    path: ["parasite"],
  })
  .refine((record) => record.heartwormTest === undefined || record.type === "exam", {
    message: "A heartworm test is written on an exam",
    path: ["heartwormTest"],
  })
  .refine((record) => record.boosterDueOn === undefined || record.boosterDueOn > record.date, {
    message: "A booster is due after the shot, not before it",
    path: ["boosterDueOn"],
  })
  .refine((record) => !needsProduct(record.type) || (record.product ?? "").trim() !== "", {
    message: "Say what was given: the name on the bottle",
    path: ["product"],
  })
  .refine((record) => record.dose === undefined || record.dose.amount > 0, {
    message: "A dose is more than zero",
    path: ["dose"],
  }) as unknown as z.ZodType<HealthRecord>;

/**
 * The date an animal is clear of this treatment.
 *
 * Undefined when the product carries no withdrawal — which is not the same as
 * a withdrawal of zero days, and the distinction shows on the animal's page as
 * "no withdrawal" rather than "cleared today".
 */
export function withdrawalEndDate(
  record: Pick<HealthRecord, "date" | "withdrawalDays">,
): Date | undefined {
  if (record.withdrawalDays === undefined) return undefined;
  return addDays(record.date, record.withdrawalDays);
}

/** Is this treatment still holding the animal back? */
export function isUnderWithdrawal(
  record: Pick<HealthRecord, "date" | "withdrawalDays">,
  now: Date,
): boolean {
  const end = withdrawalEndDate(record);
  return end !== undefined && now < end;
}

export interface WithdrawalStatus {
  readonly animalId: Ulid;
  readonly clearsOn: Date;
  readonly product?: string | undefined;
  readonly daysRemaining: number;
}

/**
 * Everything currently held back, latest clearance winning.
 *
 * The latest date is the one that matters: two treatments a week apart clear
 * on the later of the two, and reporting the earlier one would clear an animal
 * that is not clear. Ordered by clearance date so the withdrawal board reads
 * as a queue.
 */
export function animalsUnderWithdrawal(
  records: readonly HealthRecord[],
  now: Date,
): WithdrawalStatus[] {
  const latest = new Map<Ulid, WithdrawalStatus>();

  for (const record of records) {
    if (!isUnderWithdrawal(record, now)) continue;
    const clearsOn = withdrawalEndDate(record) as Date;
    const existing = latest.get(record.animalId);
    if (existing !== undefined && existing.clearsOn >= clearsOn) continue;

    latest.set(record.animalId, {
      animalId: record.animalId,
      clearsOn,
      product: record.product,
      daysRemaining: Math.ceil((clearsOn.getTime() - now.getTime()) / 86_400_000),
    });
  }

  return [...latest.values()].sort(
    (left, right) => left.clearsOn.getTime() - right.clearsOn.getTime(),
  );
}

/** Can this animal go to the packer or the sale barn today? */
export function isClearForSale(
  records: readonly HealthRecord[],
  animalId: Ulid,
  now: Date,
): boolean {
  return !records.some((record) => record.animalId === animalId && isUnderWithdrawal(record, now));
}

/**
 * Whether the dose a record asks for next has been given: a later record for
 * the same animal with the same product, or, where no product was written
 * down, of the same kind. There is no separate "done" flag, because the next
 * dose is itself a health record and it carries the date after it.
 *
 * The later record has to be dated nearer the day the dose was due than the
 * day of the dose that asked for it. So one given a few days early answers
 * the reminder, and the same product logged for something else the week
 * after the first does not make the reminder leave without a word.
 *
 * A worming dose that says what it is against is only answered by one against
 * the same thing: a flea chew does not give the heartworm dose.
 */
export function boosterGiven(record: HealthRecord, records: readonly HealthRecord[]): boolean {
  const product = record.product?.trim().toLowerCase();
  const given = new Date(record.date).getTime();
  const due = record.boosterDueOn === undefined ? given : new Date(record.boosterDueOn).getTime();
  const halfway = given + Math.max(0, due - given) / 2;
  return records.some(
    (other) =>
      other.id !== record.id &&
      other.deletedAt === undefined &&
      other.animalId === record.animalId &&
      new Date(other.date).getTime() > halfway &&
      (record.parasite === undefined || other.parasite === record.parasite) &&
      (product === undefined || product === ""
        ? other.type === record.type
        : other.product?.trim().toLowerCase() === product),
  );
}

/**
 * The next dose, copied from the last one (PETS-R7): the same animal, kind,
 * product, dose, route and withdrawal, given at `at`. Its own next date is as
 * far ahead as the last one's was, in whole days. The lot, the stock it drew
 * from, who gave it and what it cost are not copied: those belong to the dose
 * they were written for.
 */
export function nextDose(
  last: HealthRecord,
  at: Date,
): Pick<
  HealthRecord,
  | "animalId"
  | "type"
  | "date"
  | "product"
  | "dose"
  | "route"
  | "withdrawalDays"
  | "boosterDueOn"
  | "parasite"
> {
  const gap =
    last.boosterDueOn === undefined
      ? 0
      : Math.round(
          (new Date(last.boosterDueOn).getTime() - new Date(last.date).getTime()) / 86_400_000,
        );
  return {
    animalId: last.animalId,
    type: last.type,
    date: at,
    ...(last.product === undefined ? {} : { product: last.product }),
    ...(last.dose === undefined ? {} : { dose: last.dose }),
    ...(last.route === undefined ? {} : { route: last.route }),
    ...(last.withdrawalDays === undefined ? {} : { withdrawalDays: last.withdrawalDays }),
    ...(last.parasite === undefined ? {} : { parasite: last.parasite }),
    ...(gap > 0 ? { boosterDueOn: addDays(at, gap) } : {}),
  };
}

export interface BoosterDue {
  readonly record: HealthRecord;
  readonly dueOn: Date;
  readonly overdue: boolean;
}

/**
 * Boosters coming up, and the ones already missed.
 *
 * A booster is "given" when a later record of the same product exists for
 * the animal (`boosterGiven`) — there is no separate completion flag, because
 * the second shot is itself a health record and asking someone to log it twice
 * guarantees the two disagree. A shot given a few days early counts.
 */
export function boosterDue(
  records: readonly HealthRecord[],
  now: Date,
  leadDays = 7,
): BoosterDue[] {
  const horizon = addDays(now, leadDays);

  return records
    .filter((record) => record.boosterDueOn !== undefined)
    .filter((record) => !boosterGiven(record, records) && (record.boosterDueOn as Date) <= horizon)
    .map((record) => ({
      record,
      dueOn: record.boosterDueOn as Date,
      overdue: (record.boosterDueOn as Date) < now,
    }))
    .sort((left, right) => left.dueOn.getTime() - right.dueOn.getTime());
}

/** One animal's history, most recent first. */
export function healthHistoryFor(records: readonly HealthRecord[], animalId: Ulid): HealthRecord[] {
  return records
    .filter((record) => record.animalId === animalId)
    .sort((left, right) => right.date.getTime() - left.date.getTime());
}
