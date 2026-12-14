import { z } from "zod";

/**
 * Money is stored in whole cents.
 *
 * Floating-point dollars drift, and this app adds up feed purchases, treatment
 * costs, hauling, and packer checks to produce a per-animal P&L someone will
 * make decisions on. Integer cents cannot drift.
 */

export interface Money {
  /** Whole cents. Negative is allowed — a credit is a real thing. */
  readonly cents: number;
}

export const moneySchema = z.object({
  cents: z.number().int(),
});

export function money(cents: number): Money {
  if (!Number.isInteger(cents)) {
    throw new TypeError(`Money must be whole cents, got ${cents}`);
  }
  return { cents };
}

/**
 * Dollars to money. Takes a number, or the text of a form field as typed: a
 * dollar sign, commas and spaces are ignored, so "$1,200.50" is 120050 cents.
 * Text that is not an amount throws a message a screen can show, where it used
 * to become NaN and fail with "Money must be whole cents, got NaN".
 */
export function fromDollars(dollars: number | string): Money {
  const value = typeof dollars === "number" ? dollars : Number(dollars.replace(/[\s$,]/g, ""));
  if (!Number.isFinite(value)) {
    throw new TypeError("Enter the amount as a number, like 1200.50");
  }
  return money(Math.round(value * 100));
}

export function toDollars(value: Money): number {
  return value.cents / 100;
}

export function addMoney(left: Money, right: Money): Money {
  return money(left.cents + right.cents);
}

export function subtractMoney(left: Money, right: Money): Money {
  return money(left.cents - right.cents);
}

export function sumMoney(values: readonly Money[]): Money {
  return values.reduce((total, value) => addMoney(total, value), money(0));
}

/**
 * Round to the nearest cent, correcting for binary floating-point error first.
 *
 * `100 * 1.005` evaluates to 100.49999999999999, which rounds *down* and
 * quietly loses a cent. Normalizing to 12 significant digits before rounding
 * recovers the value a person would have written down. Integer cents protect
 * addition; this protects scaling.
 */
function roundCents(value: number): number {
  return Math.round(Number(value.toPrecision(12)));
}

/** Used for per-head feed allocation, where the divisor is a headcount. */
export function divideMoney(value: Money, divisor: number): Money {
  if (divisor === 0) throw new RangeError("Cannot divide money by zero");
  return money(roundCents(value.cents / divisor));
}

export function multiplyMoney(value: Money, factor: number): Money {
  return money(roundCents(value.cents * factor));
}

export function compareMoney(left: Money, right: Money): number {
  return left.cents - right.cents;
}

export function formatMoney(value: Money, currency = "USD", locale = "en-US"): string {
  return currencyFormat(currency, locale).format(toDollars(value));
}

/**
 * One `Intl.NumberFormat` per currency and locale, built on first use.
 *
 * Constructing one is the expensive part of formatting — tens of microseconds,
 * against well under one to format with it — and every list with a price on
 * each row was paying it per row, per render. There are only ever a couple of
 * pairs in play, so the cache never needs evicting.
 */
const currencyFormats = new Map<string, Intl.NumberFormat>();

function currencyFormat(currency: string, locale: string): Intl.NumberFormat {
  const key = `${locale}|${currency}`;
  let format = currencyFormats.get(key);
  if (format === undefined) {
    format = new Intl.NumberFormat(locale, { style: "currency", currency });
    currencyFormats.set(key, format);
  }
  return format;
}
