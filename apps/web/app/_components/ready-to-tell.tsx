"use client";

import { useId } from "react";

import { dollars, invoiceTotals, lineCents, type GroupInvoice } from "@galaxy-farm/module-cattle";

import { CustomerDraftButtons } from "@/app/_components/customer-draft";
import { invoiceDraftedDraft } from "@/lib/customer-draft";

/**
 * "Tell them it is ready": the note for a finished invoice, for Eli to copy or
 * mail. Shown wherever a draft is opened once its pick-up is complete, so the
 * note is one step from the draft that was just built. Drafts only: nothing
 * here sends a message or writes to QuickBooks.
 */
export function ReadyToTellNote({
  draft,
  ownerName,
  email,
}: {
  readonly draft: GroupInvoice;
  readonly ownerName: string;
  readonly email: string | undefined;
}) {
  const headingId = useId();
  const total = invoiceTotals(draft.lines).subtotalCents;
  const note = invoiceDraftedDraft({
    ownerName,
    total: dollars(total),
    lines: draft.lines.map((line) => ({
      item: line.item,
      description: line.description,
      quantity: line.quantity,
      amount: dollars(lineCents(line)),
    })),
  });

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h3 id={headingId} className="text-base font-semibold text-ink">
        Tell them it is ready
      </h3>
      <CustomerDraftButtons email={email} draft={note} />
    </section>
  );
}
