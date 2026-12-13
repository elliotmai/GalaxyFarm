"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import {
  Button,
  EmptyState,
  PageBody,
  PageHeader,
  PlusIcon,
  Select,
  StatusChip,
  TextInput,
  buttonClass,
  useToast,
  type StatusKind,
} from "@galaxy-farm/ui";
import type { Animal, Contact, Ulid } from "@galaxy-farm/core";
import {
  INVOICE_ITEMS,
  INVOICE_STATUS_LABELS,
  buildInvoiceCharges,
  dollars,
  draftAsText,
  invoiceTotals,
  lineCents,
  type ChosenCharge,
  type FreeCharge,
  type GroupDropOff,
  type GroupInvoice,
  type InvoiceLine,
  type InvoiceStatus,
} from "@galaxy-farm/module-cattle";

import { ReadyToTellNote } from "@/app/_components/ready-to-tell";
import { setUpOverride } from "@/app/(admin)/_components/up-override";
import { pickUpComplete, pickedUpWithoutDraft } from "@/lib/invoice-queue";
import { useInvoicing } from "@/lib/invoicing";
import { useRecords } from "@/lib/local/use-records";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * Build invoice (Eli, 2026-12-07): services and charges for one customer, shown
 * as a sheet to copy into QuickBooks by hand. Drafts only. Nothing is sent to
 * QuickBooks and nobody is messaged.
 */

const LIST =
  "flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel";
const CARD = "flex flex-col gap-2 rounded-density border border-rule bg-panel p-density";

const STATUS_KIND: Readonly<Record<InvoiceStatus, StatusKind>> = {
  draft: "neutral",
  ready: "due",
  entered: "done",
};

interface FreeRow {
  readonly key: number;
  item: string;
  description: string;
  quantity: string;
  price: string;
}

/** Dollars typed into a field, as cents. Text that is not a number becomes NaN and the builder refuses it. */
function centsFrom(text: string): number {
  return text.trim() === "" ? 0 : Math.round(Number(text) * 100);
}

/** A typed quantity. Blank, not a number, or negative counts as 0: a line cannot go below nothing. */
function quantityFrom(text: string): number {
  const value = Number(text);
  return text.trim() === "" || !Number.isFinite(value) || value < 0 ? 0 : value;
}

export function InvoiceBuilder({
  contactId,
  propertyId,
  actorId,
}: {
  readonly contactId: string;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const pathname = usePathname();
  const invoicing = useInvoicing(propertyId, actorId);
  const { records: contacts, loading } = useRecords<Contact>("contacts", { propertyId });
  const { records: animals } = useRecords<Animal>("animals", { propertyId });
  const { records: dropOffs } = useRecords<GroupDropOff>("groupDropOffs", { propertyId });

  const customer = contacts.find((held) => held.id === contactId && held.deletedAt === undefined);
  const name = customer?.name ?? "Customer";

  const [counts, setCounts] = useState<Readonly<Record<string, number>>>({});
  const [descriptions, setDescriptions] = useState<Readonly<Record<string, string>>>({});
  const [prices, setPrices] = useState<Readonly<Record<string, string>>>({});
  const [free, setFree] = useState<readonly FreeRow[]>([]);
  const [seq, setSeq] = useState(0);
  const [problem, setProblem] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [buildingId, setBuildingId] = useState<Ulid | undefined>();
  const [result, setResult] = useState<GroupInvoice | undefined>();
  const { show } = useToast();
  // Refs, not state: a second tap in the same frame must not start a second create.
  const making = useRef(false);
  const building = useRef(new Set<Ulid>());

  // The address is /admin/customers/<id>/invoice, so the way up is named here:
  // back to this customer, not to the customers list.
  useEffect(
    () => setUpOverride(pathname, { href: `/admin/customers/${contactId}`, label: name }),
    [pathname, contactId, name],
  );

  if (loading && customer === undefined) {
    return (
      <PageBody>
        <RecordsWait label="Loading customer…" />
      </PageBody>
    );
  }
  if (customer === undefined) {
    return (
      <PageBody>
        <EmptyState
          title="Customer not found"
          detail="They may have been merged into someone else or moved to Trash."
          action={
            <Link href="/admin/customers" className={buttonClass("secondary")}>
              Back to customers
            </Link>
          }
        />
      </PageBody>
    );
  }

  const setCount = (item: string, quantity: number) =>
    setCounts((current) => ({ ...current, [item]: quantity }));
  const setDescription = (item: string, text: string) =>
    setDescriptions((current) => ({ ...current, [item]: text }));
  const setPrice = (item: string, text: string) =>
    setPrices((current) => ({ ...current, [item]: text }));
  const changeFree = (key: number, patch: Partial<FreeRow>) =>
    setFree((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  /**
   * Fill the catalog rows from a past bill, so a repeat sale is not counted again.
   * Only the price of a no-list-price item is copied: a list-price item has no
   * price field on screen, so a copied price there would be hidden in the total.
   */
  function copyLastBill(bill: GroupInvoice) {
    // The copy replaces what was typed, so the toast can put it back.
    const before = { counts, descriptions, prices };
    const nextCounts: Record<string, number> = {};
    const nextDescriptions: Record<string, string> = {};
    const nextPrices: Record<string, string> = {};
    for (const line of bill.lines) {
      const catalogItem = INVOICE_ITEMS.find((item) => item.name === line.item);
      if (catalogItem === undefined) continue;
      nextCounts[line.item] = (nextCounts[line.item] ?? 0) + line.quantity;
      if (line.description.trim() !== "") {
        nextDescriptions[line.item] = [nextDescriptions[line.item], line.description.trim()]
          .filter(Boolean)
          .join("; ");
      }
      if (catalogItem.cents === 0) nextPrices[line.item] = (line.unitCents / 100).toFixed(2);
    }
    setCounts(nextCounts);
    setDescriptions(nextDescriptions);
    setPrices(nextPrices);
    show({
      message: "Filled from the last bill",
      tone: "success",
      action: {
        label: "Undo",
        onAct: () => {
          setCounts(before.counts);
          setDescriptions(before.descriptions);
          setPrices(before.prices);
        },
      },
    });
  }

  /** The lines as they stand in the form, or why they cannot be made yet. */
  function formLines(): { readonly lines: InvoiceLine[] } | { readonly problem: string } {
    const charges: ChosenCharge[] = INVOICE_ITEMS.map((item) => {
      const typed = prices[item.name];
      return {
        item: item.name,
        quantity: counts[item.name] ?? 0,
        description: descriptions[item.name] ?? "",
        unitCents: typed === undefined || typed.trim() === "" ? undefined : centsFrom(typed),
      };
    });
    const others: FreeCharge[] = free.map((row) => ({
      item: row.item,
      description: row.description,
      quantity: row.quantity.trim() === "" ? 0 : Number(row.quantity),
      unitCents: centsFrom(row.price),
    }));
    try {
      return { lines: buildInvoiceCharges({ charges, free: others }) };
    } catch (error) {
      return { problem: error instanceof Error ? error.message : "Check the charges" };
    }
  }

  const form = formLines();
  const previewLines = "lines" in form ? form.lines : [];
  const subtotalCents = invoiceTotals(previewLines).subtotalCents;

  async function makeDraft() {
    if (making.current) return;
    const built = formLines();
    if (!("lines" in built)) {
      setProblem(built.problem);
      return;
    }
    if (built.lines.length === 0) {
      setProblem("Choose at least one charge, or add an other charge.");
      return;
    }
    setProblem(undefined);
    making.current = true;
    setBusy(true);
    try {
      // A customer's draft: no pick-up behind it, so no dropOffId or groupId.
      const made = await invoicing.draftApi.create({
        ownerId: contactId,
        invoiceDate: new Date(),
        lines: built.lines,
        status: "draft",
      } as never);
      if (!made.ok) {
        setProblem("Could not make the draft. Nothing was saved.");
        return;
      }
      setResult(made.value);
    } finally {
      making.current = false;
      setBusy(false);
    }
  }

  async function buildFromRecords(drop: GroupDropOff) {
    if (building.current.has(drop.id)) return;
    building.current.add(drop.id);
    setBuildingId(drop.id);
    try {
      const made = await invoicing.buildDraft({ drop, animals, contacts });
      if (made.ok) setResult(made.value);
      else {
        show({
          message:
            made.error.kind === "blocked" ? made.error.message : "Could not build that invoice",
          tone: "danger",
        });
      }
    } finally {
      // crud-guard: allow-unconfirmed — clears an in-flight flag in a local Set; nothing is stored
      building.current.delete(drop.id);
      setBuildingId(undefined);
    }
  }

  if (result !== undefined) {
    return (
      <PageBody>
        <div className="flex flex-col gap-density">
          <PageHeader eyebrow="Customers" title="Build invoice" subtitle={name} />
          <InvoiceSheet
            draft={result}
            name={name}
            email={customer.emails[0]?.address}
            readyToTell={pickUpComplete(result, dropOffs)}
            onBuildAnother={() => {
              // A fresh start: the next draft must not repeat this one's charges.
              setResult(undefined);
              setProblem(undefined);
              setCounts({});
              setDescriptions({});
              setPrices({});
              setFree([]);
            }}
          />
        </div>
      </PageBody>
    );
  }

  const mine = dropOffs.filter(
    (drop) => drop.deletedAt === undefined && drop.ownerId === customer.id,
  );
  const waiting = pickedUpWithoutDraft(mine, invoicing.drafts);
  const billed = mine
    .flatMap((drop) => {
      const draft = invoicing.drafts.find(
        (candidate) => candidate.dropOffId === drop.id && candidate.deletedAt === undefined,
      );
      return draft === undefined ? [] : [{ drop, draft }];
    })
    .sort((a, b) => b.drop.droppedOffOn.getTime() - a.drop.droppedOffOn.getTime())
    .slice(0, 5);
  // The drafts are already on this screen, so the last bill costs no extra read.
  const lastBill: GroupInvoice | undefined = invoicing.drafts
    .filter((draft) => draft.deletedAt === undefined && draft.ownerId === customer.id)
    .sort((a, b) => b.invoiceDate.getTime() - a.invoiceDate.getTime())[0];

  return (
    <PageBody>
      <div className="flex flex-col gap-density">
        <PageHeader
          eyebrow="Customers"
          title="Build invoice"
          subtitle={`${name}. A draft to type into QuickBooks by hand; nothing is sent from here.`}
        />

        {lastBill === undefined ? null : (
          <section aria-labelledby="last-bill-heading" className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="last-bill-heading" className="gf-label">
                Last billed{" "}
                {lastBill.invoiceDate.toLocaleDateString(undefined, {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </h2>
              <Button onClick={() => copyLastBill(lastBill)}>Use these quantities</Button>
            </div>
            <ul className={LIST}>
              {lastBill.lines.map((line, index) => (
                <li
                  key={index}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="font-semibold text-ink">{line.item}</span>
                    {line.description.trim() === "" ? null : (
                      <span className="text-sm text-muted">{line.description}</span>
                    )}
                  </span>
                  <span className="text-sm tabular-nums text-ink">
                    {line.quantity} × {dollars(line.unitCents)} = {dollars(lineCents(line))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="charges-heading" className="flex flex-col gap-2">
          <h2 id="charges-heading" className="gf-label">
            Services and charges
          </h2>
          <ul className={LIST}>
            {INVOICE_ITEMS.map((item) => {
              const quantity = counts[item.name] ?? 0;
              const noListPrice = item.cents === 0;
              return (
                <li key={item.name} className="flex flex-col gap-2 p-density">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="flex min-w-0 flex-col">
                      <span className="font-semibold text-ink">{item.name}</span>
                      <span className="text-sm text-muted tabular-nums">
                        {noListPrice ? "No list price" : `${dollars(item.cents)} each`}
                      </span>
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        aria-label={`Fewer ${item.name}`}
                        disabled={quantity <= 0}
                        why={"None to take off"}
                        onClick={() => setCount(item.name, Math.max(0, quantity - 1))}
                      >
                        −
                      </Button>
                      {/* A zero shows blank, so typing 13 does not leave a "0" in front of it. */}
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        placeholder="0"
                        aria-label={`Quantity of ${item.name}`}
                        value={quantity === 0 ? "" : quantity}
                        onChange={(event) => setCount(item.name, quantityFrom(event.target.value))}
                        className="min-h-target w-20 rounded-density border border-edge bg-panel px-2 text-center text-lg font-semibold tabular-nums text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-action"
                      />
                      <Button
                        aria-label={`More ${item.name}`}
                        onClick={() => setCount(item.name, quantity + 1)}
                      >
                        +
                      </Button>
                    </div>
                  </div>
                  {noListPrice ? (
                    <TextInput
                      label={`Price for ${item.name} ($)`}
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      value={prices[item.name] ?? ""}
                      onChange={(event) => setPrice(item.name, event.target.value)}
                      hint="This item has no list price, so type the price for this sale"
                    />
                  ) : null}
                  {quantity > 0 ? (
                    <TextInput
                      label={`Description for ${item.name}`}
                      value={descriptions[item.name] ?? ""}
                      onChange={(event) => setDescription(item.name, event.target.value)}
                      hint="Optional, for example which cow or which sire"
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-labelledby="other-heading" className="flex flex-col gap-2">
          <h2 id="other-heading" className="gf-label">
            Other charges
          </h2>
          {free.map((row) => (
            <fieldset key={row.key} className={CARD}>
              <legend className="sr-only">Other charge</legend>
              <Select
                label="Item"
                value={row.item}
                onChange={(event) => changeFree(row.key, { item: event.target.value })}
                options={INVOICE_ITEMS.map((item) => ({ value: item.name, label: item.name }))}
              />
              <TextInput
                label="Description"
                value={row.description}
                onChange={(event) => changeFree(row.key, { description: event.target.value })}
              />
              <div className="grid grid-cols-2 gap-density">
                <TextInput
                  label="Qty"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={row.quantity}
                  onChange={(event) => changeFree(row.key, { quantity: event.target.value })}
                />
                <TextInput
                  label="Price ($)"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  value={row.price}
                  onChange={(event) => changeFree(row.key, { price: event.target.value })}
                />
              </div>
              <div className="flex justify-end">
                <Button
                  variant="ghost"
                  onClick={() => setFree((current) => current.filter((r) => r.key !== row.key))}
                >
                  Remove charge
                </Button>
              </div>
            </fieldset>
          ))}
          <div>
            <Button
              onClick={() => {
                setFree((current) => [
                  ...current,
                  {
                    key: seq,
                    item: "Other Services",
                    description: "",
                    quantity: "1",
                    price: "",
                  },
                ]);
                setSeq(seq + 1);
              }}
            >
              <PlusIcon />
              Add other charge
            </Button>
          </div>
        </section>

        {mine.length === 0 ? null : (
          <section aria-labelledby="pickups-heading" className="flex flex-col gap-2">
            <h2 id="pickups-heading" className="gf-label">
              From their pick-ups
            </h2>
            {waiting.length === 0 && billed.length === 0 ? (
              <p className="text-sm text-muted">No pick-ups from them yet.</p>
            ) : (
              <ul className={LIST}>
                {waiting.map((drop) => (
                  <li
                    key={drop.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="font-semibold text-ink">
                        Picked up{" "}
                        {drop.pickedUpOn?.toLocaleDateString(undefined, {
                          day: "numeric",
                          month: "short",
                        })}
                      </span>
                      <span className="text-sm text-muted">Not billed yet</span>
                    </span>
                    <Button
                      variant="primary"
                      busy={buildingId === drop.id}
                      onClick={() => void buildFromRecords(drop)}
                    >
                      Build from records
                    </Button>
                  </li>
                ))}
                {billed.map(({ drop, draft }) => (
                  <li
                    key={drop.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="font-semibold text-ink">
                        {(drop.pickedUpOn ?? drop.droppedOffOn).toLocaleDateString(undefined, {
                          day: "numeric",
                          month: "short",
                        })}
                      </span>
                      <span className="text-sm text-muted">
                        {INVOICE_STATUS_LABELS[draft.status as InvoiceStatus]}
                      </span>
                    </span>
                    <Link
                      href={`/admin/cattle/invoices?draft=${draft.id}`}
                      className={buttonClass("secondary")}
                    >
                      Open draft
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* Pinned above the phone's tab bar, so the total and Make draft stay in reach while the list is long. */}
        <section
          aria-labelledby="total-heading"
          className="sticky bottom-[calc(4.5rem+var(--safe-bottom))] z-20 flex flex-col gap-2 rounded-density border border-rule bg-panel p-density shadow-float md:bottom-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col">
              <h2 id="total-heading" className="text-sm font-semibold text-muted">
                Total · {previewLines.length} {previewLines.length === 1 ? "line" : "lines"}
              </h2>
              <p className="font-heading text-2xl font-semibold tabular-nums text-ink">
                {dollars(subtotalCents)}
              </p>
            </div>
            <Button variant="primary" busy={busy} onClick={() => void makeDraft()}>
              Make draft
            </Button>
          </div>
          {problem === undefined ? null : (
            <p role="alert" className="text-sm font-semibold text-danger">
              {problem}
            </p>
          )}
        </section>
      </div>
    </PageBody>
  );
}

/**
 * The draft as a sheet to read off while typing it into QuickBooks. Plain
 * table, plain text: nothing here is sent anywhere.
 */
function InvoiceSheet({
  draft,
  name,
  email,
  readyToTell,
  onBuildAnother,
}: {
  readonly draft: GroupInvoice;
  readonly name: string;
  readonly email: string | undefined;
  /** True only once the pick-up is complete: the note says the cattle are ready. */
  readonly readyToTell: boolean;
  readonly onBuildAnother: () => void;
}) {
  const { show } = useToast();
  const total = invoiceTotals(draft.lines).subtotalCents;
  const when = draft.invoiceDate.toLocaleDateString(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  // Warnings carried from a records-built draft. Not part of the bill, but they
  // must be seen before the sheet is copied into QuickBooks.
  const checks = draft.lines.flatMap((line) => (line.check === undefined ? [] : [line.check]));

  async function copy() {
    try {
      await navigator.clipboard.writeText(draftAsText(draft, name));
      show({ message: "Copied", tone: "success" });
    } catch {
      show({ message: "Could not copy", tone: "danger" });
    }
  }

  return (
    <section
      aria-labelledby="sheet-heading"
      className="flex flex-col gap-density rounded-density border border-rule bg-panel p-density"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="sheet-heading" className="text-xl font-semibold text-ink">
            Invoice for {name}
          </h2>
          <p className="text-sm text-muted">{when}</p>
        </div>
        <StatusChip
          kind={STATUS_KIND[draft.status as InvoiceStatus]}
          label={INVOICE_STATUS_LABELS[draft.status as InvoiceStatus]}
        />
      </header>

      {checks.length === 0 ? null : (
        <ul
          role="status"
          className="flex flex-col gap-1 rounded-density border border-rule bg-raised p-density text-sm font-semibold text-danger"
        >
          {checks.map((check, index) => (
            <li key={index}>{check}</li>
          ))}
        </ul>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[32rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-rule text-left text-muted">
              <th scope="col" className="py-2 pr-3 font-semibold">
                Item
              </th>
              <th scope="col" className="py-2 pr-3 font-semibold">
                Description
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-semibold">
                Qty
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-semibold">
                Price
              </th>
              <th scope="col" className="py-2 text-right font-semibold">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {draft.lines.map((line, index) => (
              <tr key={index} className="border-b border-rule align-top">
                <td className="py-2 pr-3 font-semibold text-ink">{line.item}</td>
                <td className="py-2 pr-3 text-ink">{line.description}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{line.quantity}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{dollars(line.unitCents)}</td>
                <td className="py-2 text-right tabular-nums">{dollars(lineCents(line))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={4} className="py-3 pr-3 text-right font-semibold">
                Total
              </th>
              <td className="py-3 text-right text-lg font-semibold tabular-nums">
                {dollars(total)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <p className="text-sm text-muted">
        Nothing is sent to QuickBooks and nobody is messaged. This draft is for you to type into
        QuickBooks by hand.
      </p>

      {readyToTell ? <ReadyToTellNote draft={draft} ownerName={name} email={email} /> : null}

      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => void copy()}>
          Copy as text
        </Button>
        <Link
          href={`/admin/cattle/invoices?draft=${draft.id}`}
          className={buttonClass("secondary")}
        >
          Open in drafts
        </Link>
        <Button variant="ghost" onClick={onBuildAnother}>
          Build another
        </Button>
      </div>
    </section>
  );
}
