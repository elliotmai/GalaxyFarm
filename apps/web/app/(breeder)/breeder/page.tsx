import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";

import { BreederScreen } from "@/app/(breeder)/breeder/_components/breeder-screen";
import { currentActor } from "@/lib/auth";
import { withDeadline } from "@/lib/deadline";
import { breederLinkLive, breederView, EMPTY_BREEDER_VIEW } from "@/lib/breeder-store";

export const metadata = { title: "Breeding group" };
export const dynamic = "force-dynamic";

/**
 * The breeder's page (spec §5.2): mark bred, who needs bred, log a heat, and
 * the group's feeding. Read on the server each time, as the housesitter's
 * page is, so his phone holds none of the farm.
 */
export default async function BreederPage() {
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

  let view = EMPTY_BREEDER_VIEW;
  let unavailable = false;
  try {
    view = await withDeadline(breederView(actor.propertyId, now), "the breeding group");
  } catch (error) {
    console.error("[breeder:view]", error);
    unavailable = true;
  }

  // The phone page keeps a phone's measure; the layout is wide for the office.
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-density">
      <BreederScreen view={view} unavailable={unavailable} />
    </div>
  );
}
