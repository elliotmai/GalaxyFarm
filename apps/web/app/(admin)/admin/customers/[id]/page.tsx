import { AfterMount } from "@/lib/device-clock";
import { redirect } from "next/navigation";

import { CustomerPage } from "@/app/(admin)/admin/customers/[id]/_components/customer-page";
import { currentActor } from "@/lib/auth";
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
  const openAsks = await requestsFor(actor.propertyId, id as Ulid)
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
