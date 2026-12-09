import { and, desc, eq, gt, isNull } from "drizzle-orm";

import { can, type Actor } from "@galaxy-farm/core";
import { invoiceDrafts, semenInventory, type Database } from "@galaxy-farm/infra-db";

import { farmContact } from "@/lib/account-store";
import { database } from "@/lib/credential-store";
import { portalBilling, type PortalBilling } from "@/lib/portal-billing-view";
import { findUser } from "@/lib/user-store";

/**
 * A customer's invoices and stored straws, read on the server. The contact is
 * the one on the signed-in user's account, never one the browser sent. The
 * shaping to what a customer may see happens in portal-billing-view.ts.
 */
export async function customerBilling(
  actor: Actor,
  now: Date,
  db: Database = database(),
): Promise<PortalBilling | undefined> {
  if (actor.role !== "customer" || !can(actor, "records.read.own", now)) return undefined;
  const found = await findUser(actor.id, now, db);
  const contactId = found?.user.contactId;
  if (found === undefined || contactId === undefined) return undefined;
  // A removed owner is not shown their bills or straws, as in the requests page.
  if ((await farmContact(actor.propertyId, contactId, db)) === undefined) return undefined;

  const [invoices, straws] = await Promise.all([
    db
      .select()
      .from(invoiceDrafts)
      .where(
        and(
          eq(invoiceDrafts.propertyId, actor.propertyId),
          eq(invoiceDrafts.ownerId, contactId),
          isNull(invoiceDrafts.deletedAt),
        ),
      )
      .orderBy(desc(invoiceDrafts.invoiceDate)),
    db
      .select()
      .from(semenInventory)
      .where(
        and(
          eq(semenInventory.propertyId, actor.propertyId),
          eq(semenInventory.ownerContactId, contactId),
          isNull(semenInventory.deletedAt),
          gt(semenInventory.strawsOnHand, 0),
        ),
      )
      .orderBy(semenInventory.sireName),
  ]);

  return portalBilling(invoices, straws, contactId);
}
