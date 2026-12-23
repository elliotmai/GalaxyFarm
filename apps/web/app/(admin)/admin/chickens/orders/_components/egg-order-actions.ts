"use server";

import { revalidatePath } from "next/cache";

import { can } from "@galaxy-farm/core";

import { currentActor } from "@/lib/auth";
import {
  EGG_ORDER_STATUSES,
  MAX_PRICE_CENTS,
  editEggOrder,
  placeEggOrder,
  setEggOrderStatus,
  setEggPriceCents,
  type EggOrderStatus,
} from "@/lib/egg-order-store";

/** Typing in, changing and closing egg orders. Every input is checked here. */

type Outcome = { readonly ok: true } | { readonly ok: false; readonly error: string };

const NOT_ALLOWED: Outcome = { ok: false, error: "Only the farm's owner or members can do this." };

async function allowed() {
  const actor = await currentActor();
  const now = new Date();
  return actor !== undefined && can(actor, "records.write", now) ? actor : undefined;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

export async function addEggOrder(input: {
  readonly name: string;
  readonly city: string;
  readonly halfDozens: number;
  readonly phone?: string | undefined;
  readonly comments?: string | undefined;
  readonly priceCents?: number | undefined;
}): Promise<Outcome> {
  const actor = await allowed();
  if (actor === undefined) return NOT_ALLOWED;
  const result = await placeEggOrder(
    {
      name: text(input.name),
      city: text(input.city),
      halfDozens: Number(input.halfDozens),
      phone: text(input.phone),
      comments: text(input.comments),
      ...(input.priceCents === undefined ? {} : { priceCents: Number(input.priceCents) }),
    },
    "manual",
    new Date(),
    actor.propertyId,
  );
  if (!result.ok) return { ok: false, error: result.error ?? "That order was not saved." };
  revalidatePath("/admin/chickens/orders");
  return { ok: true };
}

export async function changeEggOrder(
  id: string,
  input: {
    readonly name: string;
    readonly city: string;
    readonly halfDozens: number;
    readonly phone?: string | undefined;
    readonly comments?: string | undefined;
    readonly priceCents?: number | undefined;
  },
): Promise<Outcome> {
  const actor = await allowed();
  if (actor === undefined) return NOT_ALLOWED;
  const result = await editEggOrder(
    actor.propertyId,
    text(id),
    {
      name: text(input.name),
      city: text(input.city),
      halfDozens: Number(input.halfDozens),
      phone: text(input.phone),
      comments: text(input.comments),
      ...(input.priceCents === undefined ? {} : { priceCents: Number(input.priceCents) }),
    },
    new Date(),
  );
  if (result.ok) revalidatePath("/admin/chickens/orders");
  return result;
}

export async function moveEggOrder(
  id: string,
  status: string,
  dispositionId?: string,
): Promise<
  | { readonly ok: true; readonly released: string | undefined }
  | { readonly ok: false; readonly error: string }
> {
  const actor = await allowed();
  if (actor === undefined)
    return { ok: false, error: "Only the farm's owner or members can do this." };
  if (!(EGG_ORDER_STATUSES as readonly string[]).includes(status)) {
    return { ok: false, error: "That is not a status." };
  }
  const done = await setEggOrderStatus(
    actor.propertyId,
    text(id),
    status as EggOrderStatus,
    new Date(),
    undefined,
    typeof dispositionId === "string" && dispositionId !== "" ? dispositionId : undefined,
  );
  if (done === false) return { ok: false, error: "That order is gone." };
  revalidatePath("/admin/chickens/orders");
  return { ok: true, released: done.released };
}

/** The price per half dozen, in cents. 0 hides the price from customers. */
export async function savePrice(priceCents: number): Promise<Outcome> {
  const actor = await allowed();
  if (actor === undefined) return NOT_ALLOWED;
  const cents = Number(priceCents);
  if (!Number.isInteger(cents) || cents < 0 || cents > MAX_PRICE_CENTS) {
    return { ok: false, error: "That price does not look right." };
  }
  await setEggPriceCents(actor.propertyId, cents, new Date());
  revalidatePath("/admin/chickens/orders");
  revalidatePath("/eggs");
  return { ok: true };
}
