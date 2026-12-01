import { redirect } from "next/navigation";

import { BarnDayScreen } from "@/app/(kiosk)/kiosk/program-day/barn-day-screen";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Barn day" };

/**
 * GLXY's barn day board (spec §4.4, §5.7; Eli, 2026-12-01): every show calf's
 * routine as a step × calf grid, ticked as it is done. The route keeps its
 * old name so a screen locked to it keeps working.
 */
export default async function KioskBarnDayPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/kiosk/pair?next=/kiosk/program-day");

  return <BarnDayScreen propertyId={actor.propertyId} />;
}
