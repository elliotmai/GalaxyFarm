"use server";

import { revalidatePath } from "next/cache";

import { can, isUlid, type Ulid } from "@galaxy-farm/core";

import { farmContact } from "@/lib/account-store";
import { currentActor } from "@/lib/auth";
import {
  createRequest,
  requestProblem,
  withdrawRequest,
  type GroupService,
  type ServiceKind,
} from "@/lib/request-store";
import { findUser } from "@/lib/user-store";

/**
 * A customer's requests. The contact they ask as is read from their own
 * account here, never taken from the browser.
 */

type Outcome = { readonly ok: true } | { readonly ok: false; readonly error: string };

async function customer() {
  const actor = await currentActor();
  const now = new Date();
  if (actor === undefined || actor.role !== "customer" || !can(actor, "records.read.own", now)) {
    return undefined;
  }
  const found = await findUser(actor.id, now);
  const contactId = found?.user.contactId;
  if (found === undefined || contactId === undefined) return undefined;
  // The portal shows a removed owner as not approved, and so does this.
  if ((await farmContact(actor.propertyId, contactId)) === undefined) return undefined;
  return { actor, contactId, name: found.user.name };
}

export async function sendRequest(input: {
  readonly kind: string;
  readonly headCount: number;
  readonly preferredOn: string;
  readonly notes: string;
  /** Breeding only: what the farm does. Other kinds leave it out. */
  readonly service?: string | undefined;
}): Promise<Outcome> {
  const who = await customer();
  if (who === undefined) {
    return { ok: false, error: "You can send requests once the farm has set up your account." };
  }
  const preferredOn =
    input.preferredOn === "" ? undefined : new Date(`${input.preferredOn}T12:00:00Z`);
  const request = {
    kind: String(input.kind) as ServiceKind,
    headCount: Number(input.headCount),
    preferredOn,
    notes: String(input.notes ?? "").slice(0, 2000),
    // requestProblem checks it: breeding needs one, other kinds take none.
    service:
      input.service === undefined || input.service === ""
        ? undefined
        : (String(input.service) as GroupService),
  };
  const problem = requestProblem(request);
  if (problem !== undefined) return { ok: false, error: problem };
  await createRequest(
    {
      ...request,
      propertyId: who.actor.propertyId,
      userId: who.actor.id,
      contactId: who.contactId,
      customerName: who.name,
    },
    new Date(),
  );
  revalidatePath("/account");
  revalidatePath("/account/requests");
  return { ok: true };
}

export async function cancelRequest(id: string): Promise<Outcome> {
  const who = await customer();
  if (who === undefined || !isUlid(id))
    return { ok: false, error: "That request is no longer open." };
  // crud-guard: allow-unconfirmed — the screen asks before calling this.
  const done = await withdrawRequest(
    { propertyId: who.actor.propertyId, contactId: who.contactId, id: id as Ulid },
    new Date(),
  );
  revalidatePath("/account");
  revalidatePath("/account/requests");
  return done ? { ok: true } : { ok: false, error: "That request is no longer open." };
}
