"use server";

import { can, isUlid, type Ulid } from "@galaxy-farm/core";

import { farmContact } from "@/lib/account-store";
import { currentActor } from "@/lib/auth";
import { signedFormsFor, type StoredForm } from "@/lib/forms-store";

/**
 * Reads for one customer's page. The farm's owner or members only: a kiosk
 * or a customer who has the same read capability on paper is turned away
 * here, whatever the page showed them.
 */

export type CustomerFormsOutcome =
  | { readonly ok: true; readonly forms: readonly StoredForm[] }
  | { readonly ok: false; readonly error: string };

const NOT_ALLOWED: CustomerFormsOutcome = {
  ok: false,
  error: "Only the farm's owner or members can see this.",
};

/** Every form this customer has signed, newest first. Read only. */
export async function customerSignedForms(contactId: string): Promise<CustomerFormsOutcome> {
  const actor = await currentActor();
  const now = new Date();
  if (
    actor === undefined ||
    (actor.role !== "owner" && actor.role !== "member") ||
    !can(actor, "records.read", now)
  ) {
    return NOT_ALLOWED;
  }
  if (!isUlid(contactId)) return { ok: false, error: "That customer is not on file." };
  const contact = await farmContact(actor.propertyId, contactId as Ulid);
  if (contact === undefined) return { ok: false, error: "That customer is not on file." };

  const forms = await signedFormsFor({ propertyId: actor.propertyId, contactId: contact });
  return { ok: true, forms };
}
