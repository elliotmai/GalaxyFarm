import { z } from "zod";

import {
  baseRecordSchema,
  birthDay,
  moneySchema,
  ulidSchema,
  usStateSchema,
  type Animal,
  type BaseRecord,
  type Money,
  type Ulid,
  type UsState,
} from "@galaxy-farm/core";

/**
 * Money in and money out on an animal (spec §5.2).
 *
 * Two records rather than one signed one. They read differently on a screen —
 * an acquisition asks who you bought from, a sale asks who you sold to — and
 * per-animal P&L wants them apart anyway.
 */

export const TRANSACTION_TYPES = [
  "private",
  "sale_barn",
  "auction",
  "breeding_stock",
  "show",
] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export interface AcquisitionRecord extends BaseRecord {
  readonly animalId: Ulid;
  /** Contact — who it came from. */
  readonly counterpartyId?: Ulid | undefined;
  readonly date: Date;
  readonly price: Money;
  readonly type: TransactionType;
  readonly transportNotes?: string | undefined;
  readonly notes?: string | undefined;
}

export interface SaleRecord extends BaseRecord {
  readonly animalId: Ulid;
  readonly counterpartyId?: Ulid | undefined;
  readonly date: Date;
  readonly price: Money;
  readonly type: TransactionType;
  /** What the barn took, so the net is the number that actually landed. */
  readonly commission?: Money | undefined;
  /**
   * The state she went to. A sale that leaves the farm's own state is the one
   * that asks for a health paper (CATTLE-R9), so it is kept on the sale.
   */
  readonly destinationState?: UsState | undefined;
  readonly transportNotes?: string | undefined;
  readonly notes?: string | undefined;
}

const transactionFields = {
  animalId: ulidSchema,
  counterpartyId: ulidSchema.optional(),
  date: z.coerce.date(),
  price: moneySchema,
  type: z.enum(TRANSACTION_TYPES),
  transportNotes: z.string().max(2000).optional(),
  notes: z.string().max(5000).optional(),
};

export const acquisitionRecordSchema = baseRecordSchema.extend(
  transactionFields,
) as unknown as z.ZodType<AcquisitionRecord>;

export const saleRecordSchema = baseRecordSchema.extend({
  ...transactionFields,
  commission: moneySchema.optional(),
  destinationState: usStateSchema.optional(),
}) as unknown as z.ZodType<SaleRecord>;

/** What a sale actually put in the bank. */
export function netSaleProceeds(sale: Pick<SaleRecord, "price" | "commission">): Money {
  return { cents: sale.price.cents - (sale.commission?.cents ?? 0) };
}

/**
 * What an animal was bought for, if it was bought.
 *
 * Home-raised calves have no acquisition record and that is the correct
 * answer, not zero — a P&L that treats "raised here" as "free" understates
 * every home-raised animal against every purchased one.
 */
export function acquisitionCost(
  records: readonly AcquisitionRecord[],
  animalId: Ulid,
): Money | undefined {
  const record = records.find((entry) => entry.animalId === animalId);
  return record?.price;
}

/**
 * How long the farm held an animal before it was sold (Q10, the owner,
 * 2026-12-10: "yes").
 *
 * From the day she was bought, or from her birth when she was raised here, to
 * the day of the sale. The app keeps the dates and shows the span; which tax
 * rule applies is the tax preparer's to name (Q25), so nothing here says
 * "long-term" or "short-term".
 */
export interface HoldingPeriod {
  /** What the span is counted from. */
  readonly since: "bought" | "born";
  /** Whole calendar days from the start to the sale. */
  readonly days: number;
  /** Whole calendar months from the start to the sale. */
  readonly months: number;
  /** Counted from a birth date that is a best guess. */
  readonly estimated: boolean;
}

/** A calendar day as a UTC timestamp at midnight, read in local time like the rest of the kernel. */
function calendarDay(value: Date): number {
  return Date.UTC(value.getFullYear(), value.getMonth(), value.getDate());
}

export function holdingPeriod(input: {
  readonly animal: Pick<Animal, "dob" | "dobIsEstimate">;
  /** The day she was bought, when she was. A purchase wins over a birth date. */
  readonly acquiredOn?: Date | undefined;
  readonly soldOn: Date;
}): HoldingPeriod | undefined {
  const { animal, acquiredOn, soldOn } = input;
  const start =
    acquiredOn !== undefined
      ? calendarDay(acquiredOn)
      : animal.dob !== undefined
        ? birthDay(animal.dob)
        : undefined;
  if (start === undefined) return undefined;
  const end = calendarDay(soldOn);
  if (end < start) return undefined;
  const from = new Date(start);
  const to = new Date(end);
  const months =
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
    (to.getUTCMonth() - from.getUTCMonth()) -
    (to.getUTCDate() < from.getUTCDate() ? 1 : 0);
  return {
    since: acquiredOn !== undefined ? "bought" : "born",
    days: Math.round((end - start) / 86_400_000),
    months,
    estimated: acquiredOn === undefined && animal.dobIsEstimate,
  };
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** "held 2 years 3 months from purchase", "held about 14 months from birth", "held 12 days from purchase". */
export function holdingLabel(period: HoldingPeriod): string {
  const years = Math.floor(period.months / 12);
  const months = period.months % 12;
  const span =
    period.months === 0
      ? plural(period.days, "day")
      : [
          years > 0 ? plural(years, "year") : undefined,
          months > 0 ? plural(months, "month") : undefined,
        ]
          .filter((part) => part !== undefined)
          .join(" ");
  return `held ${period.estimated ? "about " : ""}${span} from ${
    period.since === "bought" ? "purchase" : "birth"
  }`;
}
