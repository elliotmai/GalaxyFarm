import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";

import { BusinessScreen } from "@/app/(admin)/admin/business/_components/business-screen";
import type { Read } from "@/app/(admin)/admin/business/_components/server-panel";
import { currentActor } from "@/lib/auth";
import { customersBoard } from "@/lib/customer-flow-store";
import { withDeadline } from "@/lib/deadline";
import { showStringSummary } from "@/lib/glxy-portal-store";
import { listNotes, officeView } from "@/lib/office-store";

export const metadata = { title: "Business" };
export const dynamic = "force-dynamic";

/**
 * Business (spec §5.2, §5.7): the work done for other people, in one place.
 * ZNT breeding now — the running group, who to get in touch with, the tank,
 * who is coming and going, the office board, and the links for Dad and the
 * office tablet. GLXY show prep is its own block: the show string, today's
 * barn day and the running bills. Each block links to its full screen.
 *
 * Nothing here waits on the database (audit A13). The group is drawn from the
 * device; the four reads below are handed over still running, and each fills
 * its own panel when it lands or says it could not load.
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

  return (
    <BusinessScreen
      propertyId={actor.propertyId}
      actorId={actor.id}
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
      office={settle(officeView(actor.propertyId, now), "the office")}
      notes={settle(listNotes(actor.propertyId), "the board")}
      showString={settle(showStringSummary(actor.propertyId, now), "the show string")}
    />
  );
}
