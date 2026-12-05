import { redirect } from "next/navigation";

import { CustomersScreen } from "@/app/(admin)/admin/customers/_components/customers-screen";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Customers" };

/** Every customer, with where their cattle are now (Eli, 2026-12-05). */
export default async function CustomersPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/customers");
  return <CustomersScreen propertyId={actor.propertyId} actorId={actor.id} />;
}
