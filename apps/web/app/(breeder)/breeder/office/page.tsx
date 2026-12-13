import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";

import { BreederPages } from "@/app/(breeder)/breeder/_components/breeder-pages";
import { OfficeScreen } from "@/app/(breeder)/breeder/office/office-screen";
import { currentActor } from "@/lib/auth";
import { withDeadline } from "@/lib/deadline";
import { breederLinkLive } from "@/lib/breeder-store";

export const metadata = { title: "ZNT office" };
export const dynamic = "force-dynamic";

/**
 * The ZNT office screen on the breeder's link. The office tablet itself is
 * paired like a barn screen and shows the same thing at `/kiosk/office`.
 */
export default async function OfficePage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/breeder/link");
  const now = new Date();

  const live =
    can(actor, "breeding.log", now) &&
    (actor.role !== "breeder" ||
      (actor.breederLinkId !== undefined &&
        (await withDeadline(
          breederLinkLive(actor.propertyId, actor.breederLinkId),
          "the breeder link",
        ).catch(() => false))));
  if (!live) redirect("/breeder/link");

  // The board is shared with the office tablet, so his links sit under it here.
  return (
    <>
      <OfficeScreen propertyId={actor.propertyId} />
      <BreederPages here="/breeder/office" />
    </>
  );
}
