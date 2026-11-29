import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";

import { CoopScreen } from "@/app/(admin)/admin/chickens/coop/_components/coop-screen";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Coop" };

/**
 * `/admin/chickens/coop` — the coop's RFID readers (spec §5.4 "Coop
 * readers"): who is on a nest, who is probably in or out, a week of each
 * hen's visits, the tag list, and the readers' health. Read live from Hive.
 */
export default async function AdminChickensCoopPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/chickens/coop");

  return <CoopScreen canEdit={can(actor, "records.write", new Date())} />;
}
