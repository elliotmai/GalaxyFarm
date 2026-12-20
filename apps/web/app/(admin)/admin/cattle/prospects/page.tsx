import { redirect } from "next/navigation";

import { ProspectsScreen } from "@/app/(admin)/admin/cattle/prospects/_components/prospects-screen";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Sale prospects" };

/** `/admin/cattle/prospects`: the sales we are going to, newest first. */
export default async function AdminCattleProspectsPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/cattle/prospects");

  return <ProspectsScreen propertyId={actor.propertyId} actorId={actor.id} />;
}
