import { AfterMount } from "@/lib/device-clock";
import { redirect } from "next/navigation";

import { CustomerPage } from "@/app/(admin)/admin/customers/[id]/_components/customer-page";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Customer" };

export default async function CustomerRoute({ params }: { params: Promise<{ id: string }> }) {
  const actor = await currentActor();
  const { id } = await params;
  if (actor === undefined) redirect(`/login?next=/admin/customers/${id}`);
  return (
    <AfterMount>
      <CustomerPage contactId={id} propertyId={actor.propertyId} actorId={actor.id} />
    </AfterMount>
  );
}
