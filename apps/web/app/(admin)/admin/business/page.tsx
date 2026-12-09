import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";

import { BusinessScreen } from "@/app/(admin)/admin/business/_components/business-screen";
import { currentActor } from "@/lib/auth";
import { breederView, EMPTY_BREEDER_VIEW } from "@/lib/breeder-store";
import { customersBoard } from "@/lib/customer-flow-store";
import { withDeadline } from "@/lib/deadline";
import { EMPTY_SHOW_STRING, showStringSummary } from "@/lib/glxy-portal-store";
import { EMPTY_OFFICE_VIEW, listNotes, officeView, type OfficeNote } from "@/lib/office-store";

export const metadata = { title: "Business" };
export const dynamic = "force-dynamic";

/**
 * Business (spec §5.2, §5.7): the work done for other people, in one place.
 * ZNT breeding now — the running group, who to get in touch with, the tank,
 * who is coming and going, the office board, and the links for Dad and the
 * office tablet. GLXY show prep is its own block: the show string, today's
 * barn day and the running bills. Each block links to its full screen.
 */
export default async function BusinessPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/business");
  const now = new Date();
  if (!can(actor, "records.write", now)) redirect("/admin");

  const settle = <T,>(promise: Promise<T>, empty: T, label: string) =>
    withDeadline(promise, label).then(
      (value) => ({ value, unavailable: false }),
      (error: unknown) => {
        console.error(`[business:${label}]`, error);
        return { value: empty, unavailable: true };
      },
    );

  const [group, board, office, notes, showString] = await Promise.all([
    settle(breederView(actor.propertyId, now), EMPTY_BREEDER_VIEW, "the breeding group"),
    settle(
      customersBoard(actor.propertyId, now),
      { owners: [], groups: [], straws: [] },
      "the customers",
    ),
    settle(officeView(actor.propertyId, now), EMPTY_OFFICE_VIEW, "the office"),
    settle(listNotes(actor.propertyId), [] as OfficeNote[], "the board"),
    settle(showStringSummary(actor.propertyId, now), EMPTY_SHOW_STRING, "the show string"),
  ]);

  const asks = board.value.owners.flatMap((owner) => owner.asks);
  return (
    <BusinessScreen
      propertyId={actor.propertyId}
      group={group.value}
      groupUnavailable={group.unavailable}
      toContact={asks.filter((ask) => ask.status === "requested").length}
      ready={asks.filter((ask) => ask.status === "contacted").length}
      customersUnavailable={board.unavailable}
      office={office.value}
      officeUnavailable={office.unavailable}
      notes={notes.value}
      notesUnavailable={notes.unavailable}
      showString={showString.value}
      showStringUnavailable={showString.unavailable}
    />
  );
}
