"use client";

import Link from "next/link";

import { Pill } from "@galaxy-farm/ui";
import type { Animal, Contact, Ulid } from "@galaxy-farm/core";
import {
  dollars,
  type BreedingGroup,
  type GroupDropOff,
  type GroupInvoice,
} from "@galaxy-farm/module-cattle";

import { ownerCowLabel } from "@/app/(admin)/admin/cattle/group/_components/format";
import { draftTotals, pickedUpWithoutDraft } from "@/lib/invoice-queue";
import { useRecords } from "@/lib/local/use-records";

/**
 * Money, in one list (redesign: pain 5). Three states, in the order the bill
 * moves: picked up and not drafted yet, drafted and not entered in QuickBooks,
 * and entered. Read from the local store, so the list never waits on the
 * network. Storage due is not in the spec yet, so it is not listed here.
 */
export function MoneyList({ propertyId }: { propertyId: Ulid }) {
  const query = { propertyId };
  const contactsState = useRecords<Contact>("contacts", query);
  const animalsState = useRecords<Animal>("animals", query);
  const groupsState = useRecords<BreedingGroup>("breedingGroups", query);
  const dropsState = useRecords<GroupDropOff>("groupDropOffs", query);
  const draftsState = useRecords<GroupInvoice>("invoiceDrafts", query);
  const contacts = contactsState.records;
  const animals = animalsState.records;
  const groups = groupsState.records;
  const dropOffs = dropsState.records;
  const loading = contactsState.loading || dropsState.loading || draftsState.loading;

  const drafts = draftsState.records.filter((draft) => draft.deletedAt === undefined);
  const waiting = pickedUpWithoutDraft(dropOffs, draftsState.records);
  const notEntered = drafts.filter((draft) => draft.status !== "entered");
  const entered = drafts.filter((draft) => draft.status === "entered");
  const totals = draftTotals(drafts);
  const enteredCents = totals.totalCents - totals.notEnteredCents;

  const nameOf = (id: Ulid) => contacts.find((contact) => contact.id === id)?.name ?? "Owner";

  // Until the local store has read, say so: an empty list here would read as "all settled".
  if (loading) {
    return (
      <section aria-labelledby="money-list" className="flex flex-col gap-3">
        <h2 id="money-list" className="text-ink">
          Money
        </h2>
        <p className="text-sm text-muted">Adding up the bills…</p>
      </section>
    );
  }

  return (
    <section aria-labelledby="money-list" className="flex flex-col gap-3">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="money-list" className="text-ink">
          Money
        </h2>
        <Link
          href="/admin/cattle/invoices"
          className="inline-flex min-h-11 items-center font-semibold text-action underline-offset-4 hover:underline"
        >
          Open invoice drafts
        </Link>
      </header>

      <ol className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
        <li className="flex flex-col gap-1 px-density py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-semibold text-ink">Picked up, not drafted</span>
            <span className="text-sm tabular-nums text-muted">{waiting.length}</span>
          </div>
          {waiting.length === 0 ? (
            <span className="text-sm text-muted">Every recent pick-up has its draft.</span>
          ) : (
            <ul className="flex flex-col gap-1 text-sm text-ink">
              {waiting.map((drop) => (
                <li key={drop.id} className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{nameOf(drop.ownerId)}</span>
                  <span className="text-muted">
                    {groups.find((group) => group.id === drop.groupId)?.name ?? "Breeding group"}
                    {drop.animalIds.length === 0
                      ? ""
                      : ` · ${drop.animalIds
                          .map((id) => animals.find((animal) => animal.id === id))
                          .filter((animal): animal is Animal => animal !== undefined)
                          .map((animal) => ownerCowLabel(animal, contacts))
                          .join(", ")}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </li>

        <li className="flex flex-col gap-1 px-density py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-semibold text-ink">Drafted, not entered</span>
            <span className="text-sm tabular-nums text-muted">
              {notEntered.length} · {dollars(totals.notEnteredCents)}
            </span>
          </div>
          {notEntered.length === 0 ? null : (
            <ul className="flex flex-col gap-1 text-sm text-ink">
              {notEntered.map((draft) => (
                <li key={draft.id}>
                  <Link
                    href={`/admin/cattle/invoices?draft=${draft.id}`}
                    className="inline-flex min-h-11 items-center gap-2 underline-offset-4 hover:underline"
                  >
                    {nameOf(draft.ownerId)}
                    <Pill tone="neutral">Not entered</Pill>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </li>

        <li className="flex flex-col gap-1 px-density py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-semibold text-ink">Entered in QuickBooks</span>
            <span className="text-sm tabular-nums text-muted">
              {entered.length} · {dollars(enteredCents)}
            </span>
          </div>
        </li>
      </ol>
    </section>
  );
}
