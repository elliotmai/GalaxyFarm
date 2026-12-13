import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";

import { BreederScreen } from "@/app/(breeder)/breeder/_components/breeder-screen";
import { SimpleFrame } from "@/app/(breeder)/breeder/_components/simple-frame";
import { currentActor } from "@/lib/auth";
import { withDeadline } from "@/lib/deadline";
import { breederLinkLive, breederView, EMPTY_BREEDER_VIEW } from "@/lib/breeder-store";
import { EMPTY_SIMPLE_VIEW, simpleView } from "@/lib/simple-view";

export const metadata = { title: "Breeding group" };
export const dynamic = "force-dynamic";

/**
 * The breeder's page (spec §5.2), which is also the Simple view (design
 * requirements 2026-12-10, build step 1b): mark bred, who needs bred, log a
 * heat and the group's feeding, then the feed on the shelf and, while somebody
 * is away, the house list. Read on the server each time, as the housesitter's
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

  // Two reads, each with its own failure, and one after the other: the server
  // has one database connection, so side by side they queue behind each other
  // and a slow shelf would run the breeding board past its deadline too.
  const [group] = await Promise.allSettled([
    withDeadline(breederView(actor.propertyId, now), "the breeding group"),
  ]);
  const [simple] = await Promise.allSettled([
    withDeadline(simpleView(actor.propertyId, now), "the feed and the house list"),
  ]);
  if (group.status === "rejected") console.error("[breeder:view]", group.reason);
  if (simple.status === "rejected") console.error("[breeder:simple]", simple.reason);
  const view = group.status === "fulfilled" ? group.value : EMPTY_BREEDER_VIEW;

  // The phone page keeps a phone's measure; the layout is wide for the office.
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-density">
      <SimpleFrame
        view={simple.status === "fulfilled" ? simple.value : EMPTY_SIMPLE_VIEW}
        straws={view.tank}
        full={actor.role === "owner" || actor.role === "member"}
        unavailable={simple.status === "rejected"}
      >
        <BreederScreen view={view} unavailable={group.status === "rejected"} />
      </SimpleFrame>
    </div>
  );
}
