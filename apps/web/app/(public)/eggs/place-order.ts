"use server";

import { checkEggOrder, placePublicEggOrder } from "@/lib/egg-order-store";

/**
 * An egg order from the public page. No login, so nothing about the shape is
 * taken on trust: it is checked again here, a hidden field catches bots, and
 * the store caps how many a stranger can place in an hour.
 */

export type PlaceOrderOutcome =
  { readonly ok: true } | { readonly ok: false; readonly error: string };

export async function placeEggOrder(input: {
  readonly name: string;
  readonly city: string;
  readonly halfDozens: number;
  readonly comments: string;
  /** A field people never see. Anything in it is a bot filling every box. */
  readonly website: string;
}): Promise<PlaceOrderOutcome> {
  if (typeof input.website === "string" && input.website.trim() !== "") return { ok: true };
  const checked = checkEggOrder({
    name: input.name,
    city: input.city,
    halfDozens: Number(input.halfDozens),
    comments: input.comments,
  });
  if (!checked.ok) return checked;
  try {
    const result = await placePublicEggOrder(checked.value, new Date());
    if (result.ok) return { ok: true };
    if (result.reason === "busy") {
      return { ok: false, error: "A lot of orders came in just now. Try again in a little while." };
    }
    return { ok: false, error: "Egg orders are not open yet." };
  } catch (error) {
    console.error("[eggs:order]", error);
    return { ok: false, error: "Something at our end did not answer. Try again in a minute." };
  }
}
