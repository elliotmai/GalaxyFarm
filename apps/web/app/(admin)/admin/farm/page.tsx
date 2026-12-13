import { redirect } from "next/navigation";

import { PlacesScreen } from "@/app/(admin)/admin/farm/_components/places-screen";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Places" };

/**
 * Places (spec §7; look K4): the plan of the farm with a head count on every
 * pasture and pen, every place as a line under it, the machines, and what the
 * place runs on.
 *
 * The address stays `/admin/farm`, the room this has always been. The server
 * only establishes who is asking; everything drawn is read from the device's
 * own store, so the tab opens the same with no signal (§4.2).
 */
export default async function FarmPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/farm");

  return <PlacesScreen propertyId={actor.propertyId} actorId={actor.id} />;
}
