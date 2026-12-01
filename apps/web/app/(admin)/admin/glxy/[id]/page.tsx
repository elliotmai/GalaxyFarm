import { redirect } from "next/navigation";

import { can, isUlid, type Ulid } from "@galaxy-farm/core";

import { CalfScreen } from "@/app/(admin)/admin/glxy/[id]/_components/calf-screen";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Show calf" };

export default async function AdminShowCalfPage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  const actor = await currentActor();
  if (actor === undefined) redirect(`/login?next=/admin/glxy/${id}`);
  if (!can(actor, "records.write", new Date())) redirect("/admin");
  if (!isUlid(id)) redirect("/admin/glxy");

  return <CalfScreen propertyId={actor.propertyId} actorId={actor.id} enrollmentId={id as Ulid} />;
}
