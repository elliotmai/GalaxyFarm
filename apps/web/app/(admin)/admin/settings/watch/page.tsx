import { redirect } from "next/navigation";

import { WatchSettingsScreen } from "@/app/(admin)/admin/settings/_components/watch-settings-screen";
import { SettingsFrame } from "@/app/(admin)/admin/settings/_components/settings-frame";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Settings: Calving watch" };

/** Settings › Calving watch. Open to every member, as it always was. */
export default async function SettingsWatchPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/settings/watch");

  return (
    <SettingsFrame title="Calving watch">
      <WatchSettingsScreen propertyId={actor.propertyId} actorId={actor.id} />
    </SettingsFrame>
  );
}
