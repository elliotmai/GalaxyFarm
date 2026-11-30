import { redirect } from "next/navigation";

import { can, type Contact, type Ulid } from "@galaxy-farm/core";
import { repositoryFor } from "@galaxy-farm/infra-db";

import {
  CustomersScreen,
  type OwnerOption,
  type RequestRow,
} from "@/app/(admin)/admin/customers/_components/customers-screen";
import { currentActor } from "@/lib/auth";
import { database } from "@/lib/credential-store";
import { withDeadline } from "@/lib/deadline";
import { pendingCustomers, type PendingCustomer } from "@/lib/portal-store";
import { allRequests } from "@/lib/request-store";

export const metadata = { title: "Customers" };
export const dynamic = "force-dynamic";

/**
 * Sign-ups waiting to be let in, and what customers have asked for (spec
 * §5.7). Read on the server: accounts and requests never reach a device.
 */
export default async function AdminCustomersPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/customers");
  const now = new Date();
  if (!can(actor, "records.write", now)) redirect("/admin");
  const mayApprove = can(actor, "users.manage", now);

  let pending: readonly PendingCustomer[] = [];
  let owners: readonly OwnerOption[] = [];
  let requests: readonly RequestRow[] = [];
  let unavailable = false;

  try {
    const [waiting, contacts, asked] = await withDeadline(
      Promise.all([
        mayApprove ? pendingCustomers(actor.propertyId) : Promise.resolve([]),
        repositoryFor<Contact>(database(), "contacts").list({ propertyId: actor.propertyId }),
        allRequests(actor.propertyId),
      ]),
      "the customer list",
    );
    pending = waiting;
    const nameOf = new Map(contacts.map((contact) => [contact.id, contact.name]));
    owners = contacts
      .filter((contact) => contact.tags.includes("customer"))
      .map((contact) => ({
        id: contact.id as Ulid,
        name: contact.name,
        phones: contact.phones.map((phone) => phone.number),
        emails: contact.emails.map((email) => email.address.toLowerCase()),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    requests = asked.map((request) => ({
      ...request,
      ownerName: nameOf.get(request.contactId) ?? "Unknown owner",
    }));
  } catch (error) {
    console.error("[customers:list]", error);
    unavailable = true;
  }

  return (
    <CustomersScreen
      pending={pending}
      owners={owners}
      requests={requests}
      mayApprove={mayApprove}
      unavailable={unavailable}
    />
  );
}
