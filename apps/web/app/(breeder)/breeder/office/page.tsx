import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";

import { BreederScreen } from "@/app/(breeder)/breeder/_components/breeder-screen";
import { OfficePanel } from "@/app/(breeder)/breeder/office/office-panel";
import { currentActor } from "@/lib/auth";
import { withDeadline } from "@/lib/deadline";
import { breederLinkLive, breederView, EMPTY_BREEDER_VIEW } from "@/lib/breeder-store";
import { EMPTY_OFFICE_VIEW, listNotes, officeView, type OfficeNote } from "@/lib/office-store";

export const metadata = { title: "ZNT office" };
export const dynamic = "force-dynamic";

/**
 * The ZNT office screen (spec §5.2): the tablet on the office wall. The
 * breeder's page on the left, the way he works it, and the office on the
 * right: the board, the tank, and who is coming and going. Same link, same
 * writes, read on the server each time; it refreshes itself every minute.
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

  const [group, office, notes] = await Promise.all([
    withDeadline(breederView(actor.propertyId, now), "the breeding group").then(
      (view) => ({ view, unavailable: false }),
      (error: unknown) => {
        console.error("[office:group]", error);
        return { view: EMPTY_BREEDER_VIEW, unavailable: true };
      },
    ),
    withDeadline(officeView(actor.propertyId, now), "the office").then(
      (view) => ({ view, unavailable: false }),
      (error: unknown) => {
        console.error("[office:view]", error);
        return { view: EMPTY_OFFICE_VIEW, unavailable: true };
      },
    ),
    withDeadline(listNotes(actor.propertyId), "the board").then(
      (list) => ({ list, unavailable: false }),
      (error: unknown) => {
        console.error("[office:notes]", error);
        return { list: [] as OfficeNote[], unavailable: true };
      },
    ),
  ]);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="flex min-w-0 flex-col gap-density">
        <BreederScreen view={group.view} unavailable={group.unavailable} />
      </div>
      <OfficePanel
        office={office.view}
        officeUnavailable={office.unavailable}
        notes={notes.list}
        notesUnavailable={notes.unavailable}
      />
    </div>
  );
}
