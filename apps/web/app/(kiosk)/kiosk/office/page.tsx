import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";

import { OfficeScreen } from "@/app/(breeder)/breeder/office/office-screen";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "ZNT Office" };
export const dynamic = "force-dynamic";

/**
 * The ZNT office board (spec §4.4, §5.2): Dad's tablet on the office wall,
 * paired like any barn screen so it never needs a link or a sign-in again.
 * Lock it to this board in Settings, Devices.
 */
export default async function KioskOfficePage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/kiosk/pair?next=/kiosk/office");
  if (!can(actor, "breeding.log", new Date())) redirect("/kiosk");

  return <OfficeScreen propertyId={actor.propertyId} />;
}
