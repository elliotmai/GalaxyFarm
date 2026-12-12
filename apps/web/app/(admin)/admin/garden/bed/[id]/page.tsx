import { redirect } from "next/navigation";

import { BedScreen } from "@/app/(admin)/admin/garden/bed/[id]/_components/bed-screen";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Bed" };

/**
 * One garden bed (look K5): the shape one animal's page has, for a piece of
 * ground. The segment is the bed's own id, never its name, and the bed is
 * found on the device, where the garden already is (§4.2).
 */
export default async function BedPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await currentActor();
  const { id } = await params;
  if (actor === undefined) redirect(`/login?next=/admin/garden/bed/${id}`);

  return <BedScreen bedId={id} propertyId={actor.propertyId} actorId={actor.id} />;
}
