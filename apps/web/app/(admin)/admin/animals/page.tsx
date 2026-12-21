import { redirect } from "next/navigation";

import { AllAnimalsPage } from "@/app/(admin)/admin/animals/_components/species-pages";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Animals" };

/** `/admin/animals` — every animal on the place, every species, one list. */
export default async function AnimalsPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/animals");

  return <AllAnimalsPage propertyId={actor.propertyId} actorId={actor.id} />;
}
