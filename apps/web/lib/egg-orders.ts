/**
 * Egg orders (Eli, 2026-12-20). Pure: what an order is and what makes one
 * valid, shared by the public page, the farm's own form and the store.
 *
 * Eggs go by the half dozen. No price and no stock count appear anywhere an
 * order is placed.
 */

export const EGG_ORDER_STATUSES = ["open", "filled"] as const;
export type EggOrderStatus = (typeof EGG_ORDER_STATUSES)[number];

export const EGG_ORDER_SOURCES = ["public", "manual"] as const;
export type EggOrderSource = (typeof EGG_ORDER_SOURCES)[number];

export const MAX_HALF_DOZENS = 20;
export const MAX_EGG_COMMENTS = 500;

export interface EggOrder {
  readonly id: string;
  readonly name: string;
  readonly city: string;
  readonly halfDozens: number;
  readonly comments?: string;
  readonly source: EggOrderSource;
  readonly status: EggOrderStatus;
  readonly createdAt: Date;
  readonly filledAt?: Date;
}

export interface EggOrderInput {
  readonly name: string;
  readonly city: string;
  readonly halfDozens: number;
  readonly comments?: string | undefined;
}

/** "1 half dozen (6 eggs)", "2 half dozen (a dozen)", "3 half dozen (18 eggs)". */
export function eggCountLabel(halfDozens: number): string {
  const eggs = halfDozens * 6;
  const inEggs =
    eggs % 12 === 0 ? (eggs === 12 ? "a dozen" : `${eggs / 12} dozen`) : `${eggs} eggs`;
  return `${halfDozens} half dozen (${inEggs})`;
}

/** Trim and clean what a person typed, or say what is wrong with it. */
export function checkEggOrder(
  input: EggOrderInput,
):
  | {
      readonly ok: true;
      readonly value: Required<Omit<EggOrderInput, "comments">> & { comments: string };
    }
  | { readonly ok: false; readonly error: string } {
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const name = text(input.name);
  const city = text(input.city);
  const comments = text(input.comments);
  const count = Number(input.halfDozens);
  if (name.length < 2 || name.length > 120) return { ok: false, error: "Type your name." };
  if (city.length < 2 || city.length > 120) return { ok: false, error: "Type your city." };
  if (!Number.isInteger(count) || count < 1 || count > MAX_HALF_DOZENS) {
    return { ok: false, error: `Choose how many half dozen, from 1 to ${MAX_HALF_DOZENS}.` };
  }
  if (comments.length > MAX_EGG_COMMENTS) {
    return { ok: false, error: `Keep comments under ${MAX_EGG_COMMENTS} characters.` };
  }
  return { ok: true, value: { name, city, halfDozens: count, comments } };
}
