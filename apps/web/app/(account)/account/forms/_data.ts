import { can, type Actor, type Ulid } from "@galaxy-farm/core";

import { farmContact } from "@/lib/account-store";
import { signedFormsFor, type StoredForm } from "@/lib/forms-store";
import { findUser } from "@/lib/user-store";

/**
 * The signed-in customer's contact, read from their own account. Shared by the
 * forms list, the sign page and the sign action so none of them takes the
 * contact id from the browser. Not a server action file: it only reads.
 */

export interface CustomerContact {
  readonly actor: Actor;
  readonly contactId: Ulid;
}

export async function customerContact(
  actor: Actor | undefined,
): Promise<CustomerContact | undefined> {
  const now = new Date();
  if (actor === undefined || actor.role !== "customer" || !can(actor, "records.read.own", now)) {
    return undefined;
  }
  const found = await findUser(actor.id, now);
  const contactId = found?.user.contactId;
  if (found === undefined || contactId === undefined) return undefined;
  // A removed owner is not shown forms, the same as they are not shown requests.
  if ((await farmContact(actor.propertyId, contactId)) === undefined) return undefined;
  return { actor, contactId: contactId as Ulid };
}

/** Everything this customer has signed, newest first. */
export async function signedForms(contact: CustomerContact): Promise<StoredForm[]> {
  return signedFormsFor({ propertyId: contact.actor.propertyId, contactId: contact.contactId });
}
