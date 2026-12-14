import { redirect } from "next/navigation";

import { MachinesBoardScreen } from "@/app/(kiosk)/kiosk/machines/machines-board-screen";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Machines" };

export default async function KioskMachinesPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/kiosk/pair?next=/kiosk/machines");
  return <MachinesBoardScreen propertyId={actor.propertyId} />;
}
