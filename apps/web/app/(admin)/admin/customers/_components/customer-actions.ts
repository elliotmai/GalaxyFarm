"use server";

import { revalidatePath } from "next/cache";

import { can, isUlid, type Ulid } from "@galaxy-farm/core";

import { currentActor } from "@/lib/auth";
import { approveCustomer, declineCustomer } from "@/lib/portal-store";
import { decideRequest } from "@/lib/request-store";

/**
 * Letting sign-ups in and answering requests, from `/admin/customers`.
 * Every input is checked here, whatever the browser sent.
 */

type Outcome = { readonly ok: true } | { readonly ok: false; readonly error: string };

const NOT_ALLOWED: Outcome = { ok: false, error: "Only the farm's owner can do this." };

export async function approveAccount(userId: string, contactId: string): Promise<Outcome> {
  const actor = await currentActor();
  const now = new Date();
  if (actor === undefined || !can(actor, "users.manage", now)) return NOT_ALLOWED;
  if (!isUlid(userId)) return { ok: false, error: "That account is no longer waiting." };
  if (contactId !== "" && !isUlid(contactId)) {
    return { ok: false, error: "Choose an owner from the list." };
  }
  const result = await approveCustomer(
    {
      propertyId: actor.propertyId,
      userId: userId as Ulid,
      contactId: contactId === "" ? undefined : (contactId as Ulid),
      actorId: actor.id,
    },
    now,
  );
  revalidatePath("/admin/customers");
  return result;
}

export async function declineAccount(userId: string): Promise<Outcome> {
  const actor = await currentActor();
  const now = new Date();
  if (actor === undefined || !can(actor, "users.manage", now)) return NOT_ALLOWED;
  if (!isUlid(userId)) return { ok: false, error: "That account is no longer waiting." };
  // crud-guard: allow-unconfirmed — the screen asks before calling this.
  const done = await declineCustomer(
    { propertyId: actor.propertyId, userId: userId as Ulid, actorId: actor.id },
    now,
  );
  revalidatePath("/admin/customers");
  return done ? { ok: true } : { ok: false, error: "That account is no longer waiting." };
}

export async function answerRequest(id: string, approve: boolean, reply: string): Promise<Outcome> {
  const actor = await currentActor();
  const now = new Date();
  if (actor === undefined || !can(actor, "records.write", now)) {
    return { ok: false, error: "Only the farm's owner or members can do this." };
  }
  if (!isUlid(id)) return { ok: false, error: "That request is no longer open." };
  const text = String(reply).trim().slice(0, 2000);
  if (!approve && text === "") {
    return { ok: false, error: "Say why, so they know what to do next." };
  }
  const done = await decideRequest(
    { propertyId: actor.propertyId, id: id as Ulid, approve: Boolean(approve), reply: text },
    now,
  );
  revalidatePath("/admin/customers");
  return done ? { ok: true } : { ok: false, error: "That request is no longer open." };
}
