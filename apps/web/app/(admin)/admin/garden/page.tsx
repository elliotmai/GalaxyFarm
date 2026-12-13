import { redirect } from "next/navigation";

import { GardenTodayScreen } from "@/app/(admin)/admin/garden/_components/garden-today-screen";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Garden: Today" };

/**
 * The garden's front door (§5.5, §7 `/admin/garden`).
 *
 * What needs doing this fortnight, the frost dates the season hangs from, and
 * one tap to each of the other garden sections. It reads the same records the
 * sections do; nothing here is kept separately.
 */
export default async function AdminGardenPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/garden");

  return <GardenTodayScreen propertyId={actor.propertyId} actorId={actor.id} />;
}
