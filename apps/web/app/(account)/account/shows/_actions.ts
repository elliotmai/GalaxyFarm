"use server";

import { revalidatePath } from "next/cache";

import { can } from "@galaxy-farm/core";

import { farmContact } from "@/lib/account-store";
import { currentActor } from "@/lib/auth";
import { addOwnerShowEntry, type OwnerShowInput } from "@/lib/glxy-portal-store";
import { findUser } from "@/lib/user-store";

type Outcome = { readonly ok: true } | { readonly ok: false; readonly error: string };

/**
 * A show the owner enters for their own calf (Q23). The contact comes from the
 * signed-in account, never from the browser, and the store checks the calf is
 * theirs.
 */
export async function addShow(input: OwnerShowInput): Promise<Outcome> {
  const actor = await currentActor();
  const now = new Date();
  if (actor === undefined || actor.role !== "customer" || !can(actor, "records.read.own", now)) {
    return { ok: false, error: "Sign in to your own account to add a show." };
  }
  const found = await findUser(actor.id, now);
  const contactId = found?.user.contactId;
  if (contactId === undefined || (await farmContact(actor.propertyId, contactId)) === undefined) {
    return { ok: false, error: "You can add shows once the farm has set up your account." };
  }
  const result = await addOwnerShowEntry(actor, contactId, {
    enrollmentId: String(input.enrollmentId),
    showName: String(input.showName ?? ""),
    showDate: String(input.showDate ?? ""),
    location: input.location === undefined ? undefined : String(input.location),
    showClass: input.showClass === undefined ? undefined : String(input.showClass),
    askFarmToShow: input.askFarmToShow === true,
  });
  if (result.ok) revalidatePath("/account/shows");
  return result;
}
