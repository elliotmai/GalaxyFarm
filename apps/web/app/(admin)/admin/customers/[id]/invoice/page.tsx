import { AfterMount } from "@/lib/device-clock";
import { redirect } from "next/navigation";

import { InvoiceBuilder } from "@/app/(admin)/admin/customers/[id]/_components/invoice-builder";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Build invoice" };

/**
 * `/admin/customers/<id>/invoice`: services and charges for one customer, shown
 * as a draft to copy into QuickBooks by hand (Eli, 2026-12-07). Drafts only.
 */
export default async function CustomerInvoiceRoute({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await currentActor();
  const { id } = await params;
  if (actor === undefined) redirect(`/login?next=/admin/customers/${id}/invoice`);
  return (
    <AfterMount>
      <InvoiceBuilder contactId={id} propertyId={actor.propertyId} actorId={actor.id} />
    </AfterMount>
  );
}
