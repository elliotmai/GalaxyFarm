"use client";

import { useSearchParams } from "next/navigation";
import { useId, useState } from "react";

import {
  Button,
  EmptyState,
  Modal,
  PageBody,
  PageHeader,
  Pill,
  PlusIcon,
  Select,
  TextInput,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";
import { fromDollars, type Contact, type Ulid } from "@galaxy-farm/core";
import {
  INVOICE_ITEMS,
  INVOICE_STATUSES,
  INVOICE_STATUS_LABELS,
  dollars,
  draftAsText,
  draftTotalCents,
  lineCents,
  type GroupInvoice,
  type InvoiceLine,
  type InvoiceStatus,
} from "@galaxy-farm/module-cattle";

import { useInvoicing } from "@/lib/invoicing";
import { useRecords } from "@/lib/local/use-records";

/**
 * Invoice drafts (Eli, 2026-12-05). The bill for a group visit, built from
 * what the group already recorded. The farm reads it, fixes it, and types it
 * into QuickBooks by hand: nothing here is sent to QuickBooks.
 */

const LIST =
  "flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel";

const TONE: Record<InvoiceStatus, "neutral" | "action" | "calm"> = {
  draft: "neutral",
  ready: "action",
  entered: "calm",
};

export function InvoicesScreen({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const params = useSearchParams();
  const invoicing = useInvoicing(propertyId, actorId);
  const { records: contacts } = useRecords<Contact>("contacts", { propertyId });
  const [openId, setOpenId] = useState<Ulid | undefined>(
    (params.get("draft") as Ulid | null) ?? undefined,
  );
  const nameOf = (id: Ulid) => contacts.find((contact) => contact.id === id)?.name ?? "Owner";
  const drafts = invoicing.drafts
    .filter((draft) => draft.deletedAt === undefined)
    .sort((a, b) => b.invoiceDate.getTime() - a.invoiceDate.getTime());
  const opened = drafts.find((draft) => draft.id === openId);

  return (
    <PageBody>
      <div className="flex flex-col gap-density">
        <PageHeader
          eyebrow="Business"
          title="Invoice drafts"
          subtitle="Built from the group's records. Type them into QuickBooks; nothing is sent from here."
        />
        {drafts.length === 0 ? (
          <EmptyState
            title="No drafts yet"
            detail="Open a breeding group and tap Build invoice on an owner."
          />
        ) : (
          <ul className={LIST}>
            {drafts.map((draft) => (
              <li key={draft.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(draft.id)}
                  className="flex min-h-target w-full flex-wrap items-center gap-x-2 gap-y-1 p-density text-left hover:bg-raised focus-visible:outline-2 focus-visible:outline-action"
                >
                  <span className="flex min-w-0 flex-1 basis-40 flex-col">
                    <span className="truncate font-semibold text-ink">{nameOf(draft.ownerId)}</span>
                    <span className="text-sm text-muted">
                      {draft.invoiceDate.toLocaleDateString(undefined, {
                        day: "numeric",
                        month: "short",
                      })}{" "}
                      · {draft.lines.length} line{draft.lines.length === 1 ? "" : "s"}
                    </span>
                  </span>
                  <span className="font-semibold tabular-nums">
                    {dollars(draftTotalCents(draft))}
                  </span>
                  <Pill tone={TONE[draft.status as InvoiceStatus]}>
                    {INVOICE_STATUS_LABELS[draft.status as InvoiceStatus]}
                  </Pill>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {opened === undefined ? null : (
        <DraftEditor
          key={opened.id}
          draft={opened}
          ownerName={nameOf(opened.ownerId)}
          invoicing={invoicing}
          onClose={() => setOpenId(undefined)}
        />
      )}
    </PageBody>
  );
}

interface EditLine {
  readonly key: number;
  item: string;
  description: string;
  quantity: string;
  price: string;
  readonly source: InvoiceLine | undefined;
}

function DraftEditor({
  draft,
  ownerName,
  invoicing,
  onClose,
}: {
  readonly draft: GroupInvoice;
  readonly ownerName: string;
  readonly invoicing: ReturnType<typeof useInvoicing>;
  readonly onClose: () => void;
}) {
  const { show } = useToast();
  const confirmDelete = useConfirmDelete();
  const formId = useId();
  const [seq, setSeq] = useState(draft.lines.length);
  const [lines, setLines] = useState<EditLine[]>(
    draft.lines.map((line, index) => ({
      key: index,
      item: line.item,
      description: line.description,
      quantity: String(line.quantity),
      price: (line.unitCents / 100).toFixed(2),
      source: line,
    })),
  );
  const [status, setStatus] = useState<InvoiceStatus>(draft.status as InvoiceStatus);
  const [number, setNumber] = useState(draft.quickbooksNumber ?? "");
  const [busy, setBusy] = useState(false);

  const asLines = (): InvoiceLine[] =>
    lines.map((line) => ({
      ...(line.source ?? {}),
      item: line.item,
      description: line.description,
      quantity: Number(line.quantity || "0"),
      unitCents: fromDollars(Number(line.price || "0")).cents,
    }));
  const total = draftTotalCents({ lines: asLines() });
  const checks = lines.flatMap((line) =>
    line.source?.check === undefined ? [] : [line.source.check],
  );

  const change = (key: number, patch: Partial<EditLine>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await invoicing.draftApi.update(draft.id, {
        lines: asLines(),
        status,
        ...(number.trim() === "" ? {} : { quickbooksNumber: number.trim() }),
      } as Partial<GroupInvoice>);
      if (!result.ok) {
        show({ message: "Could not save that", tone: "danger" });
        return;
      }
      show({ message: "Draft saved", tone: "success" });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    const text = draftAsText({ lines: asLines(), invoiceDate: draft.invoiceDate }, ownerName);
    try {
      await navigator.clipboard.writeText(text);
      show({ message: "Copied", tone: "success" });
    } catch {
      show({ message: "Could not copy", tone: "danger" });
    }
  }

  async function remove() {
    const confirmed = await confirmDelete({
      tier: "standard",
      recordName: `Invoice draft for ${ownerName}`,
      entity: "invoice draft",
      dependents: [],
      consequence: "Semen it billed goes back to unbilled, so a new draft picks it up.",
      action: "Delete",
    });
    if (!confirmed) return;
    await invoicing.discard(draft);
    onClose();
  }

  return (
    <Modal
      title={`Invoice for ${ownerName}`}
      placement="side"
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            Save
          </Button>
          <Button onClick={() => void copy()}>Copy as text</Button>
          <Button variant="ghost" onClick={() => void remove()}>
            Delete draft
          </Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void save(event)}
        className="flex flex-col gap-density"
      >
        {checks.length === 0 ? null : (
          <ul className="flex flex-col gap-1 rounded-density border border-rule bg-raised p-density text-sm text-danger">
            {checks.map((check, index) => (
              <li key={index}>{check}</li>
            ))}
          </ul>
        )}
        {lines.map((line) => (
          <fieldset
            key={line.key}
            className="flex flex-col gap-2 rounded-density border border-rule p-density"
          >
            <legend className="sr-only">{line.item}</legend>
            <Select
              label="Item"
              value={line.item}
              onChange={(event) => {
                const known = INVOICE_ITEMS.find((item) => item.name === event.target.value);
                change(line.key, {
                  item: event.target.value,
                  ...(known !== undefined && Number(line.price || "0") === 0
                    ? { price: (known.cents / 100).toFixed(2) }
                    : {}),
                });
              }}
              options={[
                ...(INVOICE_ITEMS.some((item) => item.name === line.item)
                  ? []
                  : [{ value: line.item, label: line.item }]),
                ...INVOICE_ITEMS.map((item) => ({ value: item.name, label: item.name })),
              ]}
            />
            <TextInput
              label="Description"
              value={line.description}
              onChange={(event) => change(line.key, { description: event.target.value })}
            />
            <div className="grid grid-cols-2 gap-density">
              <TextInput
                label="Qty"
                type="number"
                inputMode="decimal"
                step="any"
                value={line.quantity}
                onChange={(event) => change(line.key, { quantity: event.target.value })}
              />
              <TextInput
                label="Price ($)"
                type="number"
                inputMode="decimal"
                step="0.01"
                value={line.price}
                onChange={(event) => change(line.key, { price: event.target.value })}
              />
            </div>
            <div className="flex items-center justify-between text-sm text-muted">
              <span className="tabular-nums">
                {dollars(
                  lineCents({
                    quantity: Number(line.quantity || "0"),
                    unitCents: fromDollars(Number(line.price || "0")).cents,
                  }),
                )}
              </span>
              <Button
                variant="ghost"
                onClick={() => setLines((current) => current.filter((l) => l.key !== line.key))}
              >
                Remove line
              </Button>
            </div>
          </fieldset>
        ))}
        <div>
          <Button
            onClick={() => {
              setLines((current) => [
                ...current,
                {
                  key: seq,
                  item: "Other Services",
                  description: "",
                  quantity: "1",
                  price: "0.00",
                  source: undefined,
                },
              ]);
              setSeq(seq + 1);
            }}
          >
            <PlusIcon />
            Add line
          </Button>
        </div>
        <p className="text-lg font-semibold tabular-nums">Total {dollars(total)}</p>
        <Select
          label="Status"
          value={status}
          onChange={(event) => setStatus(event.target.value as InvoiceStatus)}
          options={INVOICE_STATUSES.map((value) => ({
            value,
            label: INVOICE_STATUS_LABELS[value],
          }))}
        />
        <TextInput
          label="QuickBooks invoice number"
          value={number}
          onChange={(event) => setNumber(event.target.value)}
        />
      </form>
    </Modal>
  );
}
