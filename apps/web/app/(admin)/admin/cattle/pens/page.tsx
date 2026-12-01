import { redirect } from "next/navigation";

import { PensScreen } from "@/app/(admin)/admin/cattle/pens/_components/pens-screen";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Pens" };

export default async function AdminCattlePensPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/cattle/pens");

  return <PensScreen propertyId={actor.propertyId} />;
}
