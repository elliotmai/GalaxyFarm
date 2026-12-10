import type { GroupDropOff, GroupInvoice, InvoiceStatus } from "@galaxy-farm/module-cattle";
import { cowsStillHere, draftTotalCents } from "@galaxy-farm/module-cattle";

/**
 * The queues on the Invoice drafts screen (Eli, 2026-12-05).
 *
 * Pure: the screen reads the records and hands them here. Nothing is sent to
 * QuickBooks from any of it.
 */

/** Why a draft cannot be marked "Entered in QuickBooks" yet, or undefined when it can. */
export function enteredProblem(
  status: InvoiceStatus,
  quickbooksNumber: string,
): string | undefined {
  if (status !== "entered") return undefined;
  if (quickbooksNumber.trim() === "") {
    return "Type the QuickBooks invoice number before marking it entered. Without it nobody can find the invoice again.";
  }
  return undefined;
}

/** The drafts' own totals, for the summary line at the top of the list. */
export function draftTotals(drafts: readonly GroupInvoice[]): {
  readonly totalCents: number;
  readonly notEnteredCents: number;
  readonly notEnteredCount: number;
} {
  let totalCents = 0;
  let notEnteredCents = 0;
  let notEnteredCount = 0;
  for (const draft of drafts) {
    const cents = draftTotalCents(draft);
    totalCents += cents;
    if (draft.status !== "entered") {
      notEnteredCents += cents;
      notEnteredCount += 1;
    }
  }
  return { totalCents, notEnteredCents, notEnteredCount };
}

/**
 * Drop-offs that have been picked up and have no invoice draft yet: the bill
 * still to be made. A drop-off with a draft, live or deleted-and-restored, is
 * covered by that draft; a deleted draft does not count.
 *
 * Only recent pick-ups. Years of older ones were billed in QuickBooks without a
 * draft here, and a queue that opens full of settled bills is one nobody reads.
 */
export const UNBILLED_LOOKBACK_DAYS = 60;

export function pickedUpWithoutDraft(
  dropOffs: readonly GroupDropOff[],
  drafts: readonly GroupInvoice[],
  now: Date = new Date(),
): GroupDropOff[] {
  const oldest = now.getTime() - UNBILLED_LOOKBACK_DAYS * 86_400_000;
  const billed = new Set(
    drafts
      .filter((draft) => draft.deletedAt === undefined && draft.dropOffId !== undefined)
      .map((draft) => draft.dropOffId),
  );
  return dropOffs
    .filter((drop) => drop.deletedAt === undefined)
    .filter((drop) => (drop.pickedUpOn?.getTime() ?? 0) >= oldest && !billed.has(drop.id))
    .sort((a, b) => (a.pickedUpOn?.getTime() ?? 0) - (b.pickedUpOn?.getTime() ?? 0));
}

/**
 * Is the pick-up behind this draft complete: its drop-off is picked up and no
 * cow of it is still on the farm? A customer-only draft has no pick-up behind
 * it, so it is never ready to tell. Gates "Tell them it is ready".
 */
export function pickUpComplete(draft: GroupInvoice, drops: readonly GroupDropOff[]): boolean {
  if (draft.dropOffId === undefined) return false;
  const drop = drops.find((candidate) => candidate.id === draft.dropOffId);
  return drop !== undefined && drop.pickedUpOn !== undefined && cowsStillHere(drop).length === 0;
}
