import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";

import { DevicesScreen } from "@/app/(admin)/admin/settings/_components/devices-screen";
import { SettingsFrame } from "@/app/(admin)/admin/settings/_components/settings-frame";
import { currentActor } from "@/lib/auth";
import { withDeadline } from "@/lib/deadline";
import { listDeletedDevices, listDevices, type KioskDevice } from "@/lib/device-store";
import { hasKioskPin } from "@/lib/kiosk-pin-store";

export const metadata = { title: "Settings: Kiosk devices" };

/** Settings › Kiosk devices (§4.4, §4.5). Owners only (`devices.manage`). */
export default async function SettingsDevicesPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/settings/devices");

  if (!can(actor, "devices.manage", new Date())) redirect("/admin/settings");

  let devices: readonly KioskDevice[] = [];
  let deleted: readonly KioskDevice[] = [];
  let pinSet = false;
  let unavailable: string | undefined;
  try {
    [devices, deleted, pinSet] = await withDeadline(
      Promise.all([
        listDevices(actor.propertyId),
        listDeletedDevices(actor.propertyId),
        hasKioskPin(actor.propertyId),
      ]),
      "the kiosk device list",
    );
  } catch (error) {
    console.error("[settings:devices]", error);
    unavailable =
      "Could not reach the database, so the list of kiosk devices is not here. Everything else on this page is read from this device and is unaffected.";
  }

  return (
    <SettingsFrame title="Kiosk devices">
      <DevicesScreen
        propertyId={actor.propertyId}
        devices={devices}
        deleted={deleted}
        pinSet={pinSet}
        {...(unavailable === undefined ? {} : { unavailable })}
      />
    </SettingsFrame>
  );
}
