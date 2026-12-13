import { redirect } from "next/navigation";

import { PlaceScreen } from "@/app/(admin)/admin/farm/_components/place-screen";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Place" };

/**
 * One place (look K4): its jobs, who is there now, one log for all of them and
 * what happened there lately.
 *
 * The segment is the place's own id, never its name: a pasture gets renamed,
 * and a link that broke when it did would be a link nobody could trust. The
 * place is found on the device, because the places are already there (§4.2).
 */
export default async function PlacePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await currentActor();
  const { id } = await params;
  if (actor === undefined) redirect(`/login?next=/admin/farm/${id}`);

  return <PlaceScreen zoneId={id} propertyId={actor.propertyId} actorId={actor.id} />;
}
