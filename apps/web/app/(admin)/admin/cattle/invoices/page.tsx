import { Suspense } from "react";
import { redirect } from "next/navigation";

import { InvoicesScreen } from "@/app/(admin)/admin/cattle/invoices/_components/invoices-screen";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Invoice drafts" };

export default async function AdminInvoicesPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/cattle/invoices");

  // `?draft=` opens one draft, so the group page can link straight to it.
  return (
    <Suspense>
      <InvoicesScreen propertyId={actor.propertyId} actorId={actor.id} />
    </Suspense>
  );
}
