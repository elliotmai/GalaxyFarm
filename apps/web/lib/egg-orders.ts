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
  readonly filledAt?: Date | undefined;
  readonly createdAt: Date;
}

export interface EggOrderInput {
  readonly name: string;
  readonly city: string;
  readonly halfDozens: number;
  readonly comments?: string | undefined;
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
  if (
    !Number.isInteger(input.halfDozens) ||
    input.halfDozens < 1 ||
    input.halfDozens > MAX_HALF_DOZENS
  ) {
    return `Choose how many, from a half dozen up to ${MAX_HALF_DOZENS / 2} dozen.`;
  }
  if ((input.comments ?? "").trim().length > MAX_COMMENTS) return "Those comments are too long.";
  return undefined;
}
