import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";

import { BusinessScreen, type Zoned } from "@/app/(admin)/admin/business/_components/business-screen";
import type { Read } from "@/app/(admin)/admin/business/_components/server-panel";
import { DEFAULT_TIMEZONE } from "@/lib/board-api";
import { database } from "@/lib/credential-store";
import { currentActor } from "@/lib/auth";
import { customersBoard } from "@/lib/customer-flow-store";
import { withDeadline } from "@/lib/deadline";
import { listDevices, isPaired, isRevoked } from "@/lib/device-store";
import { showStringSummary } from "@/lib/glxy-portal-store";
import { listNotes, officeView } from "@/lib/office-store";
import { farmTimeZone } from "@/lib/sitter-store";

export const metadata = { title: "Business" };
export const dynamic = "force-dynamic";

/**
 * Business (spec §5.2, §5.7): the work done for other people, in one place.
 * The four doors first (Customers, ZNT, GLXY, Tanks), then only what needs
 * attention, then the rest folded away: the running group, the show string,
 * the money and the board. Each block links to its full screen.
 *
 * Nothing here waits on the database (audit A13). The group is drawn from the
 * device; the reads below are handed over still running, and each fills
 * its own panel when it lands or says it could not load. The set-up for Dad's
 * link and the office tablet lives in Settings, Devices.
 */
export default async function BusinessPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/business");
  const now = new Date();
  if (!can(actor, "records.write", now)) redirect("/admin");

  /** Never rejects: a read that failed is a panel that says so, not a broken page. */
  const settle = <T,>(promise: Promise<T>, label: string): Promise<Read<T>> =>
    withDeadline(promise, label).then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => {
        console.error(`[business:${label}]`, error);
        return { ok: false as const };
      },
    );

  /**
   * The farm's zone, read alongside the reads below. It never rejects: a farm
   * whose zone cannot be read is written in the default zone. Every date a
   * panel prints is written in this zone on the server and on the device.
   */
  const timeZone = withDeadline(
    farmTimeZone(database(), actor.propertyId),
    "the farm's zone",
  ).then(
    (zone) => zone ?? DEFAULT_TIMEZONE,
    (error: unknown) => {
      console.error("[business:zone]", error);
      return DEFAULT_TIMEZONE;
    },
  );
  const zoned = <T,>(read: Promise<T>): Promise<Zoned<T>> =>
    Promise.all([read, timeZone]).then(([data, zone]) => ({ timeZone: zone, data }));

  return (
    <BusinessScreen
      propertyId={actor.propertyId}
      actorId={actor.id}
      timeZone={timeZone}
      fallbackTimeZone={DEFAULT_TIMEZONE}
      requests={settle(
        customersBoard(actor.propertyId, now).then((board) => {
          const asks = board.owners.flatMap((owner) => owner.asks);
          return {
            toContact: asks.filter((ask) => ask.status === "requested").length,
            ready: asks.filter((ask) => ask.status === "contacted").length,
          };
        }),
        "the customers",
      )}
      office={settle(zoned(officeView(actor.propertyId, now)), "the office")}
      notes={settle(zoned(listNotes(actor.propertyId)), "the board")}
      showString={settle(showStringSummary(actor.propertyId, now), "the show string")}
      // Only an owner can open Settings, Devices (devices.manage), so the line
      // that points there is handed over only to one.
      screens={
        can(actor, "devices.manage", now)
          ? settle(
              listDevices(actor.propertyId).then(
                (devices) =>
                  devices.filter((device) => isPaired(device) && !isRevoked(device)).length,
              ),
              "the barn screens",
            )
          : undefined
      }
    />
  );
}
