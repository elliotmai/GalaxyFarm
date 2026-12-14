import { redirect } from "next/navigation";

import type { Ulid } from "@galaxy-farm/core";

import { KioskHome } from "@/app/(kiosk)/kiosk/_components/kiosk-home";
import { currentActor } from "@/lib/auth";
import { AfterMount } from "@/lib/device-clock";
import { withDeadline } from "@/lib/deadline";
import { findDevice } from "@/lib/device-store";
import { kioskBoardFor } from "@/lib/kiosk-boards";

export const metadata = { title: "Kiosk" };

/**
 * The kiosk home screen (spec §4.4).
 *
 * "Any screen can be locked to a single board from Settings" is enforced
 * here, not by hiding the picker: a locked screen never renders it at all —
 * it lands straight on its board, every time it is opened or refreshed, which
 * is what makes "locked" mean something on a machine nobody is going to go
 * change the URL on.
 */
export default async function KioskPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/kiosk/pair?next=/kiosk");

  let deviceName: string | undefined;

  /*
   * The read is bounded, and a bare `.catch` is not a substitute.
   *
   * This page renders on the server and asks Postgres one question. A catch
   * handles a query that *fails*; it does nothing for one that never answers,
   * and never answering is what an unreachable database does here — the
   * driver's connect timeout is thirty seconds and the pool is one connection
   * deep, so a second request queues behind the first one's backoff. The page
   * then hangs rather than rendering, which on a barn screen is a black
   * rectangle somebody has to power-cycle.
   *
   * The redirect stays outside the catch: `redirect()` works by throwing,
   * and swallowing that would leave a locked screen sitting on the picker it
   * is locked away from.
   */
  if (actor.role === "kiosk" && actor.deviceId !== undefined) {
    const device = await withDeadline(findDevice(actor.deviceId as Ulid), "the kiosk device").catch(
      (error: unknown) => {
        console.error("[kiosk:device]", error);
        return undefined;
      },
    );
    deviceName = device?.name;

    const locked = kioskBoardFor(device?.lockedToBoard);
    if (locked !== undefined) redirect(locked.route);
  }

  return (
    <AfterMount>
      <KioskHome
        {...(deviceName === undefined ? {} : { deviceName })}
        propertyId={actor.propertyId}
        openApp={actor.role === "kiosk"}
      />
    </AfterMount>
  );
}
