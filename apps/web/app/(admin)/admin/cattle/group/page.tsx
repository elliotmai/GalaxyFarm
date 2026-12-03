import { redirect } from "next/navigation";

import { GroupScreen } from "@/app/(admin)/admin/cattle/group/_components/group-screen";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "This season's breeding" };

export default async function AdminCattleGroupPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/cattle/group");

  return <GroupScreen propertyId={actor.propertyId} actorId={actor.id} />;
}
