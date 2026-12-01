import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";

import { ShowStringScreen } from "@/app/(admin)/admin/glxy/_components/show-string-screen";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Show string" };

export default async function AdminShowStringPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/glxy");
  if (!can(actor, "records.write", new Date())) redirect("/admin");

  return <ShowStringScreen propertyId={actor.propertyId} actorId={actor.id} />;
}
