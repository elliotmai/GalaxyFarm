import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";

import { BreederPages } from "@/app/(breeder)/breeder/_components/breeder-pages";
import { GroupsScreen } from "@/app/(breeder)/breeder/groups/groups-screen";
import { currentActor } from "@/lib/auth";
import { breederGroups, EMPTY_BREEDER_GROUPS } from "@/lib/breeder-groups";
import { breederLinkLive } from "@/lib/breeder-store";
import { withDeadline } from "@/lib/deadline";

export const metadata = { title: "Groups" };
export const dynamic = "force-dynamic";

/**
 * Setting groups up on the breeder's link (spec §5.2; Eli, 2026-12-10): start
 * a group, and say who is coming to it with how many head, what the farm does
 * for them, and a note. Read on the server each time, as his breeding page is.
 */
export default async function BreederGroupsPage() {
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

  let view = EMPTY_BREEDER_GROUPS;
  let unavailable = false;
  try {
    view = await withDeadline(breederGroups(actor.propertyId, now), "the breeding groups");
  } catch (error) {
    console.error("[breeder:groups]", error);
    unavailable = true;
  }

  // A phone's measure, as his breeding page keeps.
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-density">
      <GroupsScreen view={view} unavailable={unavailable} />
      <BreederPages here="/breeder/groups" />
    </div>
  );
}
