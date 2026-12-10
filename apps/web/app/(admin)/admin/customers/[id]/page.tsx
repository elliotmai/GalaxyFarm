import { AfterMount } from "@/lib/device-clock";
import { redirect } from "next/navigation";

import { CustomerPage } from "@/app/(admin)/admin/customers/[id]/_components/customer-page";
import { currentActor } from "@/lib/auth";
import { withDeadline } from "@/lib/deadline";
import type { Ulid } from "@galaxy-farm/core";

import { requestsFor } from "@/lib/request-store";
import { OPEN_STATUSES } from "@/lib/service-requests";

export const metadata = { title: "Customer" };

export default async function CustomerRoute({ params }: { params: Promise<{ id: string }> }) {
  const actor = await currentActor();
  const { id } = await params;
  if (actor === undefined) redirect(`/login?next=/admin/customers/${id}`);
  // Open asks sit above the tabs, each with its reply draft. A read failure
  // leaves the page working without them.
  // Bounded: without a deadline a slow database held the whole page for it.
  const openAsks = await withDeadline(requestsFor(actor.propertyId, id as Ulid), "the open asks")
    .then((asks) => asks.filter((ask) => OPEN_STATUSES.includes(ask.status)))
    .catch((error: unknown) => {
      console.error("[customer:asks]", error);
      return [];
    });
  return (
    <AfterMount>
      <CustomerPage
        contactId={id}
        propertyId={actor.propertyId}
        actorId={actor.id}
        openAsks={openAsks}
      />
    </AfterMount>
  );
}
