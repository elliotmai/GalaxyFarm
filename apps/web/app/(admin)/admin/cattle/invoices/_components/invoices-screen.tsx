"use client";

import Link from "next/link";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import {
  Button,
  HeroStat,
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
  useHashTab,
  buttonClass,
} from "@galaxy-farm/ui";
import { fromDollars, labelerFor, type Animal, type Contact, type Ulid } from "@galaxy-farm/core";
import {
  INVOICE_ITEMS,
  INVOICE_STATUSES,
  INVOICE_STATUS_LABELS,
  dollars,
  draftAsText,
  draftTotalCents,
  lineCents,
  type BreedingGroup,
  type GroupDropOff,
  type GroupInvoice,
  type InvoiceLine,
  type InvoiceStatus,
} from "@galaxy-farm/module-cattle";

import { ReadyToTellNote } from "@/app/_components/ready-to-tell";
import {
  enteredProblem,
  draftTotals,
  pickUpComplete,
  pickedUpWithoutDraft,
} from "@/lib/invoice-queue";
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
  const { records: animals } = useRecords<Animal>("animals", { propertyId });
  const { records: groups } = useRecords<BreedingGroup>("breedingGroups", { propertyId });
  const dropState = useRecords<GroupDropOff>("groupDropOffs", { propertyId });
  const dropOffs = dropState.records;
  const router = useRouter();
  const [openId, setOpenId] = useState<Ulid | undefined>(
    (params.get("draft") as Ulid | null) ?? undefined,
  );
  const [statusFilter, setStatusFilter] = useHashTab<"all" | InvoiceStatus>(
    "status",
    ["all", ...INVOICE_STATUSES],
    "all",
  );
  const nameOf = (id: Ulid) => contacts.find((contact) => contact.id === id)?.name ?? "Owner";
  const label = labelerFor(contacts);
  const drafts = invoicing.drafts
    .filter((draft) => draft.deletedAt === undefined)
    .sort((a, b) => b.invoiceDate.getTime() - a.invoiceDate.getTime());
  const shown = drafts.filter((draft) => statusFilter === "all" || draft.status === statusFilter);
  const totals = draftTotals(drafts);
  const waiting = pickedUpWithoutDraft(dropOffs, invoicing.drafts);
  const opened = drafts.find((draft) => draft.id === openId);

  // A second tap on a drop-off already being built must not make a second draft.
  const building = useRef(new Set<Ulid>());
  const [buildingId, setBuildingId] = useState<Ulid | undefined>();

  /** Opens the drop-off's draft, building it first if there is none. Returns its id. */
  async function buildFor(drop: GroupDropOff): Promise<Ulid | undefined> {
    const existing = invoicing.draftFor(drop.id);
    if (existing !== undefined) {
      setOpenId(existing.id);
      return existing.id;
    }
    if (building.current.has(drop.id)) return undefined;
    building.current.add(drop.id);
    setBuildingId(drop.id);
    try {
      const made = await invoicing.buildDraft({ drop, animals, contacts });
      if (!made.ok) return undefined;
      setOpenId(made.value.id);
      return made.value.id;
    } finally {
      building.current.delete(drop.id);
      setBuildingId(undefined);
    }
  }

  // `?build=<drop-off>` comes from the pick-up sheet's Build invoice: build that
  // one draft once, when the drop-off has loaded.
  // Waits until the drafts and drop-offs have loaded, so an existing draft is
  // found rather than made twice, then clears the param so a refresh cannot
  // build it again.
  const buildParam = params.get("build");
  const askedBuild = useRef(false);
  const ready = !dropState.loading && !invoicing.loading;
  useEffect(() => {
    if (askedBuild.current || buildParam === null || !ready) return;
    const drop = dropOffs.find((candidate) => candidate.id === buildParam);
    askedBuild.current = true;
    if (drop === undefined) {
      router.replace("/admin/cattle/invoices");
      return;
    }
    // Lands on the new draft, open, so its "Tell them it is ready" note is one
    // step away; a drop-off that could not be built lands on the list.
    let next = "/admin/cattle/invoices";
    void buildFor(drop)
      .then((id) => {
        if (id !== undefined) next = `/admin/cattle/invoices?draft=${id}`;
      })
      .finally(() => router.replace(next));
  }, [buildParam, dropOffs, ready, buildFor, router]);

  return (
    <PageBody>
      <div className="flex flex-col gap-density">
        <PageHeader
          eyebrow="Business"
          title="Invoice drafts"
          subtitle="Built from the group's records. Type them into QuickBooks; nothing is sent from here."
        />

        <section aria-labelledby="waiting-for-draft" className="flex flex-col gap-2">
          <h2 id="waiting-for-draft" className="gf-label">
            Picked up, no draft yet{waiting.length === 0 ? "" : ` · ${waiting.length}`}
          </h2>
          {waiting.length === 0 ? (
            <p className="text-sm text-muted">Every pick-up in the last 60 days has its draft.</p>
          ) : (
            <ul className={LIST}>
              {waiting.map((drop) => {
                const group = groups.find((candidate) => candidate.id === drop.groupId);
                return (
                  <li
                    key={drop.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="font-semibold text-ink">{nameOf(drop.ownerId)}</span>
                      <span className="text-sm text-muted">
                        {group?.name ?? "Breeding group"} · picked up{" "}
                        {drop.pickedUpOn?.toLocaleDateString("en-US", {
                          day: "numeric",
                          month: "short",
                        })}
                        {drop.animalIds.length === 0
                          ? ""
                          : ` · ${drop.animalIds
                              .map((id) => animals.find((a) => a.id === id))
                              .filter((a): a is Animal => a !== undefined)
                              .map((animal) => label(animal, { headed: true }))
                              .join(", ")}`}
                      </span>
                    </span>
                    <Button
                      variant="primary"
                      busy={buildingId === drop.id}
                      onClick={() => void buildFor(drop)}
                    >
                      Build invoice
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {drafts.length === 0 ? (
          <EmptyState
            title="No drafts yet"
            detail="Open a breeding group and tap Build invoice on an owner."
            action={
              <Link href="/admin/cattle/group" className={buttonClass("secondary")}>
                Open the breeding group
              </Link>
            }
          />
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <p className="text-sm text-muted tabular-nums">
                {drafts.length} {drafts.length === 1 ? "draft" : "drafts"} ·{" "}
                {dollars(totals.totalCents)} in all · {totals.notEnteredCount} not yet entered,{" "}
                {dollars(totals.notEnteredCents)}
              </p>
              <div className="w-48">
                <Select
                  label="Show"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value as "all" | InvoiceStatus)}
                  options={[
                    { value: "all", label: "All statuses" },
                    ...INVOICE_STATUSES.map((value) => ({
                      value,
                      label: INVOICE_STATUS_LABELS[value],
                    })),
                  ]}
                />
              </div>
            </div>
            {shown.length === 0 ? (
              <EmptyState title="None with that status" />
            ) : (
              <ul className={LIST}>
                {shown.map((draft) => (
                  <li key={draft.id}>
                    <button
                      type="button"
                      onClick={() => setOpenId(draft.id)}
                      className="flex min-h-target w-full flex-wrap items-center gap-x-2 gap-y-1 p-density text-left hover:bg-raised focus-visible:outline-2 focus-visible:outline-action"
                    >
                      <span className="flex min-w-0 flex-1 basis-40 flex-col">
                        <span className="truncate font-semibold text-ink">
                          {nameOf(draft.ownerId)}
                        </span>
                        <span className="text-sm text-muted">
                          {draft.invoiceDate.toLocaleDateString("en-US", {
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
          </>
        )}
      </div>
      {opened === undefined ? null : (
        <DraftEditor
          key={opened.id}
          draft={opened}
          ownerName={nameOf(opened.ownerId)}
          email={contacts.find((contact) => contact.id === opened.ownerId)?.emails[0]?.address}
          readyToTell={pickUpComplete(opened, dropOffs)}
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
  email,
  readyToTell,
  invoicing,
  onClose,
}: {
  readonly draft: GroupInvoice;
  readonly ownerName: string;
  readonly email: string | undefined;
  /** True once the pick-up is complete: the note says the cattle are ready. */
  readonly readyToTell: boolean;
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
  const [problem, setProblem] = useState<string | undefined>();
  // Set once somebody has been warned about open check flags and chose to go on.
  const [flagsAccepted, setFlagsAccepted] = useState(false);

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

  const openChecks = lines.flatMap((line) =>
    line.source?.check === undefined ? [] : [line.source.check],
  );
  const flagsOpen = openChecks.length > 0 && (status === "entered" || flagsAccepted);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    await persist(status);
  }

  /**
   * Writes the draft as GalaxyFarm's own record. Nothing is sent to QuickBooks:
   * "entered" only says the farm has typed the invoice in there by hand.
   */
  async function persist(next: InvoiceStatus) {
    const blocked = enteredProblem(next, number);
    setProblem(blocked);
    if (blocked !== undefined) return;
    // Marking it entered with the check flags still open is allowed, but only
    // on a second press, after the flags are in view.
    if (next === "entered" && openChecks.length > 0 && !flagsAccepted) {
      setFlagsAccepted(true);
      return;
    }
    setBusy(true);
    try {
      const result = await invoicing.draftApi.update(draft.id, {
        lines: asLines(),
        status: next,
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
          <Button type="submit" form={formId} busy={busy}>
            Save
          </Button>
          {status === "entered" ? null : (
            <Button variant="primary" busy={busy} onClick={() => void persist("entered")}>
              {flagsOpen && flagsAccepted ? "Mark entered anyway" : "Mark entered"}
            </Button>
          )}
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
        <HeroStat
          label={`Total · ${INVOICE_STATUS_LABELS[status]}`}
          value={dollars(total)}
          sub={`${lines.length} ${lines.length === 1 ? "line" : "lines"} · not sent anywhere; type it into QuickBooks`}
        />
        {checks.length === 0 ? null : (
          <ul className="flex flex-col gap-1 rounded-density border border-rule bg-raised p-density text-sm text-danger">
            {checks.map((check, index) => (
              <li key={index}>{check}</li>
            ))}
          </ul>
        )}
        {flagsOpen ? (
          <p role="status" className="text-sm font-semibold text-danger">
            {openChecks.length} check {openChecks.length === 1 ? "flag is" : "flags are"} still
            open.
            {flagsAccepted
              ? " Press Mark entered anyway to go ahead, once they are checked against QuickBooks."
              : " Check them against QuickBooks before marking this entered."}
          </p>
        ) : null}
        {problem === undefined ? null : (
          <p role="alert" className="text-sm font-semibold text-danger">
            {problem}
          </p>
        )}
        {readyToTell ? <ReadyToTellNote draft={draft} ownerName={ownerName} email={email} /> : null}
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
          onChange={(event) => {
            setStatus(event.target.value as InvoiceStatus);
            setFlagsAccepted(false);
            setProblem(undefined);
          }}
          options={INVOICE_STATUSES.map((value) => ({
            value,
            label: INVOICE_STATUS_LABELS[value],
          }))}
        />
        <TextInput
          label="QuickBooks invoice number"
          value={number}
          onChange={(event) => {
            setNumber(event.target.value);
            setProblem(undefined);
          }}
          hint={status === "entered" ? "Needed before the draft can be marked entered." : undefined}
        />
      </form>
    </Modal>
  );
}
