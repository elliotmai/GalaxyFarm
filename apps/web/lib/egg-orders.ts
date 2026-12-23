/**
 * Egg orders, the parts a browser bundle can import: how many there can be,
 * what they are called, and what is wrong with one. No database here.
 *
 * People order by the half dozen, so the count is kept in half dozens and
 * said as a number of eggs and dozens.
 */

/** Most half dozens one order may ask for (ten dozen). */
export const MAX_HALF_DOZENS = 20;

export const EGG_ORDER_STATUSES = ["new", "filled", "cancelled"] as const;
export type EggOrderStatus = (typeof EGG_ORDER_STATUSES)[number];

export const EGG_ORDER_STATUS_LABELS: Readonly<Record<EggOrderStatus, string>> = {
  new: "To fill",
  filled: "Filled",
  cancelled: "Cancelled",
};

export type EggOrderSource = "web" | "manual";

export interface EggOrder {
  readonly id: string;
  readonly name: string;
  readonly city: string;
  readonly halfDozens: number;
  readonly comments?: string | undefined;
  readonly source: EggOrderSource;
  readonly status: EggOrderStatus;
  /** Cents per half dozen on the day it was ordered. 0 means no price. */
  readonly priceCents: number;
  readonly filledAt?: Date | undefined;
  /** The egg-disposition entry written when it was filled, so putting it back can undo it. */
  readonly dispositionId?: string | undefined;
  /** The customer's phone number as typed. Older orders have none. */
  readonly phone?: string | undefined;
  readonly createdAt: Date;
}

export interface EggOrderInput {
  readonly name: string;
  readonly city: string;
  readonly halfDozens: number;
  readonly phone?: string | undefined;
  readonly comments?: string | undefined;
  /** Cents per half dozen. Left out, the farm's current price is used. */
  readonly priceCents?: number | undefined;
}

/** Most the farm may charge for a half dozen, in cents. A typo guard. */
export const MAX_PRICE_CENTS = 10_000;

/** "$5.00". */
export function dollars(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/** What an order comes to, in cents. */
export function orderTotalCents(halfDozens: number, priceCents: number): number {
  return halfDozens * priceCents;
}

/** "$5", "$4.50", "5" or "" to cents, or undefined when it is not money. */
export function centsFromText(text: string): number | undefined {
  const clean = text.trim().replace(/^\$/, "");
  if (clean === "") return 0;
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(clean)) return undefined;
  const cents = Math.round(Number(clean) * 100);
  return cents <= MAX_PRICE_CENTS ? cents : undefined;
}

/** "Half dozen", "1 dozen", "1½ dozen": the way somebody says what they want. */
export function dozensLabel(halfDozens: number): string {
  if (halfDozens === 1) return "Half dozen";
  const whole = Math.floor(halfDozens / 2);
  return halfDozens % 2 === 0 ? `${whole} dozen` : `${whole}½ dozen`;
}

/** "1 dozen (12 eggs)": the label plus the egg count, for lists. */
export function eggsLabel(halfDozens: number): string {
  return `${dozensLabel(halfDozens)} (${halfDozens * 6} eggs)`;
}

/** Choices for a quantity box, half dozen first. */
export const HALF_DOZEN_OPTIONS: readonly { readonly value: string; readonly label: string }[] =
  Array.from({ length: MAX_HALF_DOZENS }, (_, index) => ({
    value: String(index + 1),
    label: dozensLabel(index + 1),
  }));

/** The digits of a phone number, with a leading US "1" dropped from 11 digits. */
export function phoneDigits(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
}

/** True for a number somebody could text: 10 digits (US), or 8 to 15 with a leading "+". */
export function phoneLooksRight(phone: string): boolean {
  const text = phone.trim();
  if (!/^[+\d\s().-]+$/.test(text)) return false;
  const digits = text.replace(/\D/g, "");
  if (text.startsWith("+")) return digits.length >= 8 && digits.length <= 15;
  return phoneDigits(text).length === 10;
}

/** "(940) 555-0123" for a US number; anything else as typed. */
export function phoneLabel(phone: string): string {
  const d = phoneDigits(phone);
  return !phone.trim().startsWith("+") && d.length === 10
    ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`
    : phone.trim();
}

/** A `tel:` link that calls the number. */
export function telHref(phone: string): string {
  return smsHref(phone).replace(/^sms:/, "tel:");
}

/** An `sms:` link that opens a text to the number on a phone. */
export function smsHref(phone: string): string {
  const t = phone.trim();
  return `sms:${t.startsWith("+") ? "+" : ""}${t.replace(/\D/g, "")}`;
}

const MAX_NAME = 120;
const MAX_CITY = 120;
const MAX_COMMENTS = 1000;

/** What is wrong with an order, in a sentence, or undefined when it is fine. */
export function eggOrderProblem(input: EggOrderInput): string | undefined {
  const name = input.name.trim();
  const city = input.city.trim();
  if (name.length < 2) return "Give a name.";
  if (name.length > MAX_NAME) return "That name is too long.";
  if (city.length < 2) return "Give a city.";
  if (city.length > MAX_CITY) return "That city is too long.";
  const phone = (input.phone ?? "").trim();
  if (phone !== "" && !phoneLooksRight(phone)) return "That phone number does not look right.";
  if (
    !Number.isInteger(input.halfDozens) ||
    input.halfDozens < 1 ||
    input.halfDozens > MAX_HALF_DOZENS
  ) {
    return `Choose how many, from a half dozen up to ${MAX_HALF_DOZENS / 2} dozen.`;
  }
  if ((input.comments ?? "").trim().length > MAX_COMMENTS) return "Those comments are too long.";
  if (
    input.priceCents !== undefined &&
    (!Number.isInteger(input.priceCents) ||
      input.priceCents < 0 ||
      input.priceCents > MAX_PRICE_CENTS)
  ) {
    return "That price does not look right.";
  }
  return undefined;
}
