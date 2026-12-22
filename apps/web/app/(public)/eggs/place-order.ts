"use server";

import { headers } from "next/headers";

import { callerKey, countFailure, isLimited, type AttemptLimit } from "@/lib/attempt-limit";
import { placeEggOrder } from "@/lib/egg-order-store";

/**
 * Somebody ordering eggs from the public page. No account, so nothing about
 * the shape is taken on trust, and nothing about stock is ever sent back.
 */

export type PlaceOrderOutcome =
  { readonly ok: true } | { readonly ok: false; readonly error: string };

/** Per address: a handful of orders in an hour is a family, more is a script. */
const ORDER_LIMIT: AttemptLimit = { max: 6, windowMs: 60 * 60_000 };

export async function placeOrder(input: {
  readonly name: string;
  readonly city: string;
  readonly halfDozens: number;
  readonly phone?: string | undefined;
  readonly comments?: string | undefined;
  /** A field people never see. Anything in it is a bot filling every box. */
  readonly website: string;
}): Promise<PlaceOrderOutcome> {
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  // A bot is told it worked, so it learns nothing.
  if (text(input.website).trim() !== "") return { ok: true };

  const key = `eggs:${callerKey(await headers())}`;
  if (isLimited(key, ORDER_LIMIT)) {
    return { ok: false, error: "That is a lot of orders. Try again in a little while." };
  }
  countFailure(key, ORDER_LIMIT);

  try {
    const result = await placeEggOrder(
      {
        name: text(input.name),
        city: text(input.city),
        halfDozens: Number(input.halfDozens),
        phone: text(input.phone),
        comments: text(input.comments),
      },
      "web",
      new Date(),
    );
    if (result.ok) return { ok: true };
    if (result.reason === "invalid") return { ok: false, error: result.error ?? "Check the form." };
    if (result.reason === "busy") {
      return { ok: false, error: "The farm has a lot of orders right now. Try again later." };
    }
    return { ok: false, error: "Orders are not open yet." };
  } catch (error) {
    console.error("[eggs:order]", error);
    return { ok: false, error: "Your order was not sent. Check the signal and try again." };
  }
}
