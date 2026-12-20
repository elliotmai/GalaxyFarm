"use server";

import { revalidatePath } from "next/cache";

import { can } from "@galaxy-farm/core";

import { currentActor } from "@/lib/auth";
import {
  addManualEggOrder,
  checkEggOrder,
  editEggOrder,
  setEggOrderStatus,
  trashEggOrder,
  type EggOrderStatus,
} from "@/lib/egg-order-store";

type Outcome = { readonly ok: true } | { readonly ok: false; readonly error: string };

const NOT_ALLOWED: Outcome = { ok: false, error: "Only the farm's owner or members can do this." };
const GONE: Outcome = { ok: false, error: "That order is no longer there." };

async function worker() {
  const actor = await currentActor();
  return actor !== undefined && can(actor, "records.write", new Date()) ? actor : undefined;
}

function done(): Outcome {
  revalidatePath("/admin/chickens/eggs/orders");
  return { ok: true };
}

interface OrderForm {
  readonly name: string;
  readonly city: string;
  readonly halfDozens: number;
  readonly comments: string;
}

export async function addEggOrder(form: OrderForm): Promise<Outcome> {
  const actor = await worker();
  if (actor === undefined) return NOT_ALLOWED;
  const checked = checkEggOrder(form);
  if (!checked.ok) return checked;
  await addManualEggOrder(actor.propertyId, checked.value, new Date());
  return done();
}

export async function changeEggOrder(id: string, form: OrderForm): Promise<Outcome> {
  const actor = await worker();
  if (actor === undefined) return NOT_ALLOWED;
  const checked = checkEggOrder(form);
  if (!checked.ok) return checked;
  return (await editEggOrder(actor.propertyId, id, checked.value, new Date())) ? done() : GONE;
}

export async function markEggOrder(id: string, status: EggOrderStatus): Promise<Outcome> {
  const actor = await worker();
  if (actor === undefined) return NOT_ALLOWED;
  const status_ = status === "filled" ? "filled" : "open";
  return (await setEggOrderStatus(actor.propertyId, id, status_, new Date())) ? done() : GONE;
}

export async function removeEggOrder(id: string): Promise<Outcome> {
  const actor = await worker();
  if (actor === undefined) return NOT_ALLOWED;
  return (await trashEggOrder(actor.propertyId, id, actor.id, new Date())) ? done() : GONE;
}
