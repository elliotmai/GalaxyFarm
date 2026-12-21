import { redirect } from "next/navigation";

import { SaleScreen } from "@/app/(admin)/admin/cattle/prospects/[id]/_components/sale-screen";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Sale" };

/**
 * `/admin/cattle/prospects/<sale id>`: one sale's lots, on the device so it
 * works in a sale barn with no signal.
 */
export default async function AdminCattleSalePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await currentActor();
  const { id } = await params;
  if (actor === undefined) redirect(`/login?next=/admin/cattle/prospects/${id}`);

  return <SaleScreen saleId={id} propertyId={actor.propertyId} actorId={actor.id} />;
}
