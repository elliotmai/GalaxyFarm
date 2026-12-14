"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import { useId, useState } from "react";

import {
  Button,
  Callout,
  Checkbox,
  EmptyState,
  Modal,
  PlusIcon,
  Select,
  TextArea,
  TextInput,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";
import {
  addCalendarDays,
  endOfDay,
  formatMoney,
  fromDollars,
  startOfDay,
  type Contact,
  type CrudError,
  type Ulid,
} from "@galaxy-farm/core";
import {
  dispositionTotals,
  eggDispositionSchema,
  eggHoldLine,
  EGG_DISPOSITIONS,
  type EggDisposition,
  type EggHold,
  type EggDispositionKind,
} from "@galaxy-farm/module-poultry";

import { ListRow, RowList } from "@/app/(admin)/admin/horses/_components/list-row";
import { useMutations } from "@/lib/local/mutations";
import { todayInput } from "@/lib/date-input";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * Where the eggs went (spec §5.4).
 *
 * §5.4 calls this "lightweight, optional" and says why: it "keeps the door
 * open for real sales without pretending it's a business". So there is no
 * invoice, no customer, no price list — a date, a count, one of three things
 * that happened to them, and the money if any changed hands.
 *
 * The price is what that lot brought, not a price per egg or per dozen. A
 * per-unit price is the first step into pretending, and the entry can always
 * be split in two when a morning went two ways.
 *
 * The one thing it checks (POULTRY-R12, R28; X-R11): eggs sold or given away
 * on a day a flock's eggs are held. That needs the one override, with a
 * reason that is kept on the entry. Eggs kept are only warned about: nobody
 * is stopped from writing down what they did with their own breakfast.
 */

const KIND_LABEL: Readonly<Record<EggDispositionKind, string>> = {
  kept: "Kept",
  given: "Given away",
  sold: "Sold",
};

const KIND_OPTIONS = EGG_DISPOSITIONS.map((kind) => ({ value: kind, label: KIND_LABEL[kind] }));

function formatDate(value: Date): string {
  return value.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

interface Draft {
  readonly disposedOn: string;
  readonly quantity: string;
  readonly kind: EggDispositionKind;
  readonly contactId: string;
  readonly price: string;
  readonly notes: string;
  /** Ticked to log eggs that leave on a day they are held. */
  readonly override: boolean;
  readonly holdReason: string;
  /**
   * Graded, and washed, before they left (POULTRY-R13). A ticked box is a
   * mark on the record; an unticked one is no claim, and nothing is saved.
   */
  readonly graded: boolean;
  readonly washed: boolean;
}

function blank(): Draft {
  return {
    disposedOn: todayInput(),
    quantity: "12",
    kind: "kept",
    contactId: "",
    price: "",
    notes: "",
    override: false,
    holdReason: "",
    graded: false,
    washed: false,
  };
}

/**
 * Graded or washed (POULTRY-R13): asked only of eggs that leave the place.
 * Most are gifts and neither; the two boxes are there for the dozen that goes
 * to a market table.
 */
function LeavingChecks({
  draft,
  onChange,
}: {
  readonly draft: Draft;
  readonly onChange: (next: Draft) => void;
}) {
  if (draft.kind === "kept") return null;
  return (
    <div className="grid grid-cols-2 gap-density">
      <Checkbox
        label="Graded"
        checked={draft.graded}
        onChange={(event) => onChange({ ...draft, graded: event.target.checked })}
      />
      <Checkbox
        label="Washed"
        checked={draft.washed}
        onChange={(event) => onChange({ ...draft, washed: event.target.checked })}
      />
    </div>
  );
}

/** "graded, washed" for an entry that was marked; nothing for one that was not. */
function leavingLine(entry: EggDisposition): string | undefined {
  if (entry.kind === "kept") return undefined;
  const parts = [
    entry.graded === true ? "graded" : undefined,
    entry.washed === true ? "washed" : undefined,
  ].filter((part) => part !== undefined);
  return parts.length === 0 ? undefined : parts.join(", ");
}

/**
 * The first sale's reminder to check the market's permit (POULTRY-R14, Q21).
 *
 * Shown on the form while no eggs have been sold yet, so it is read once, at
 * the moment it matters, and is not a box on every sale after. It names what
 * the Texas egg program says (texasagriculture.gov, Egg Quality Program) and
 * leaves the market's own rule to the market.
 */
function PermitNote({ draft, sold }: { readonly draft: Draft; readonly sold: number }) {
  if (draft.kind !== "sold" || sold > 0) return null;
  return (
    <Callout tone="neutral" title="First eggs sold: check the market's permit">
      <p>
        Ungraded eggs from your own flock need no Texas egg license. Graded eggs do, and a market
        may ask its sellers for a health department permit. Ask the market before the first table.
      </p>
    </Callout>
  );
}

/**
 * The hold, said on the form, and the one way past it.
 *
 * Judged on the day the eggs leave: the app does not know which day each egg
 * was laid, so the copy says the part it cannot check.
 */
function HoldGate({
  holds,
  ended,
  draft,
  errors,
  onChange,
}: {
  readonly holds: readonly EggHold[];
  /** Holds that ended in the last fortnight, when nothing is held on the day. */
  readonly ended: readonly EggHold[];
  readonly draft: Draft;
  readonly errors: Record<string, string>;
  readonly onChange: (next: Draft) => void;
}) {
  if (holds.length === 0) {
    // Not a stop: the day is clear. But the eggs laid before it are not, and
    // some are likely still in the basket.
    return ended.length === 0 ? null : (
      <Callout tone="neutral" title="Some eggs may still be held">
        <ul className="flex flex-col gap-1">
          {ended.map((hold) => (
            <li key={hold.flockId}>{eggHoldLine(hold)}</li>
          ))}
        </ul>
        <p className="mt-1">
          Eggs laid before that day stay held. Sell or give away only the ones laid since.
        </p>
      </Callout>
    );
  }
  const leaving = draft.kind !== "kept";
  return (
    <>
      <Callout tone="danger" title="Eggs are held on this day">
        <ul className="flex flex-col gap-1">
          {holds.map((hold) => (
            <li key={hold.flockId}>{eggHoldLine(hold)}</li>
          ))}
        </ul>
        <p className="mt-1">
          {leaving
            ? "Eggs laid during a hold stay held, whenever they leave. Do not sell them or give them away."
            : "The label says not to eat eggs laid during a hold."}
        </p>
      </Callout>
      {!leaving ? null : (
        <>
          <Checkbox
            label="Log them anyway"
            hint="Only for eggs that did not come from a held flock, or are not going to be eaten."
            checked={draft.override}
            error={errors["override"]}
            onChange={(event) => onChange({ ...draft, override: event.target.checked })}
          />
          {!draft.override ? null : (
            <TextArea
              label="Why these eggs can go"
              rows={2}
              required
              maxLength={500}
              hint="Kept on the entry."
              value={draft.holdReason}
              error={errors["holdReason"]}
              onChange={(event) => onChange({ ...draft, holdReason: event.target.value })}
            />
          )}
        </>
      )}
    </>
  );
}

export function DispositionsPanel({
  dispositions,
  contacts,
  loading,
  holdsOn,
  justEnded,
  holdsReady = true,
  propertyId,
  actorId,
}: {
  readonly dispositions: readonly EggDisposition[];
  readonly contacts: readonly Contact[];
  readonly loading: boolean;
  /** The holds on eggs leaving the place on a day. Left out, nothing is held. */
  readonly holdsOn?: ((day: Date) => readonly EggHold[]) | undefined;
  /** Holds that ended shortly before a day, for the note about eggs laid before it. */
  readonly justEnded?: ((day: Date) => readonly EggHold[]) | undefined;
  /** False until the flocks, feeds and plans have been read: the check cannot answer yet. */
  readonly holdsReady?: boolean | undefined;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const mutations = useMutations<EggDisposition>(
    "eggDispositions",
    "eggDispositions",
    eggDispositionSchema,
    propertyId,
    actorId,
  );
  const confirmDelete = useConfirmDelete();
  const { show } = useToast();

  const [draft, setDraft] = useState<Draft>(blank);
  const [editing, setEditing] = useState<EggDisposition | undefined>();
  const [editDraft, setEditDraft] = useState<Draft | undefined>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  /** Whether the log form is open. It is a side panel, so the list stays put. */
  const [logging, setLogging] = useState(false);
  const formId = useId();

  // Whole days to the end of today: an entry dated today is stored at midday,
  // and a window ending at this instant would leave this morning's out.
  const now = endOfDay(new Date());
  const month = { from: startOfDay(addCalendarDays(now, -29)), to: now };
  const { byKind, revenue } = dispositionTotals(dispositions, month);

  const contactName = (id: Ulid | undefined) =>
    id === undefined ? undefined : contacts.find((contact) => contact.id === id)?.name;

  /** The holds on the day a draft names. */
  function holdsFor(source: Draft): readonly EggHold[] {
    const day = new Date(`${source.disposedOn}T12:00:00`);
    return holdsOn === undefined || Number.isNaN(day.getTime()) ? [] : holdsOn(day);
  }

  /** The holds that ended shortly before the day a draft names. */
  function endedFor(source: Draft): readonly EggHold[] {
    const day = new Date(`${source.disposedOn}T12:00:00`);
    return justEnded === undefined || Number.isNaN(day.getTime()) ? [] : justEnded(day);
  }

  /** A change to the override or its reason takes their own errors away. */
  function changeHold(set: (next: Draft) => void) {
    return (next: Draft) => {
      setErrors((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([key]) => key !== "override" && key !== "holdReason"),
        ),
      );
      set(next);
    };
  }

  /** What stops a draft: eggs leaving on a held day without the override and its reason. */
  function holdRefusal(source: Draft): Record<string, string> | undefined {
    if (source.kind === "kept") return undefined;
    // Fails closed: before the medicine and feeds are read, "nothing is held"
    // is not an answer.
    if (!holdsReady) {
      return { notReady: "Still reading the flocks' medicine. Try again in a moment." };
    }
    if (holdsFor(source).length === 0) return undefined;
    if (!source.override) {
      return { override: "Eggs are held on this day. Tick this to log them anyway." };
    }
    if (source.holdReason.trim() === "") return { holdReason: "Say why these eggs can go." };
    return undefined;
  }

  function fields(source: Draft) {
    const overridden = source.kind !== "kept" && source.override && holdsFor(source).length > 0;
    return {
      // Only an entry that went past a hold carries one. Any other save
      // clears it, so a corrected day or kind does not keep a stale reason.
      holdReason: overridden ? source.holdReason.trim() : undefined,
      disposedOn: new Date(`${source.disposedOn}T12:00:00`),
      quantity: source.quantity.trim() === "" ? Number.NaN : Number(source.quantity),
      kind: source.kind,
      contactId: source.contactId === "" ? undefined : (source.contactId as Ulid),
      // Only a sale carries one — the schema refuses a price on eggs that were
      // given away, and a field left filled in after switching the kind is the
      // easiest way to meet that refusal by accident.
      price:
        source.kind !== "sold" || source.price.trim() === ""
          ? undefined
          : fromDollars(source.price),
      notes: source.notes.trim() === "" ? undefined : source.notes.trim(),
      // Only eggs that leave carry them; kept eggs are nobody's business.
      // Sent as undefined when unticked, which takes a mark off on an edit.
      graded: source.kind !== "kept" && source.graded ? true : undefined,
      washed: source.kind !== "kept" && source.washed ? true : undefined,
    };
  }

  function reportErrors(error: CrudError) {
    setErrors(
      error.kind === "validation"
        ? Object.fromEntries(
            error.issues.map((issue) => [
              String(issue.path[0]),
              humanizeValidationMessage(issue.message),
            ]),
          )
        : { quantity: "Could not save. Check the fields and try again." },
    );
  }

  async function record(event: React.FormEvent) {
    event.preventDefault();
    setErrors({});
    const refusal = holdRefusal(draft);
    if (refusal !== undefined) {
      setErrors(refusal);
      return;
    }
    setBusy(true);

    try {
      const result = await mutations.create(fields(draft) as never);
      if (!result.ok) {
        reportErrors(result.error);
        return;
      }

      show({
        message: `${KIND_LABEL[draft.kind]} — ${result.value.quantity} eggs`,
        tone: "success",
        action: {
          label: "Undo",
          // crud-guard: allow-unconfirmed — the Undo on the toast for an entry just written
          onAct: () => void mutations.remove(result.value.id, "Undone"),
        },
      });
      // The kind and the date stay: a dozen to the neighbor is usually
      // followed by a dozen to somebody else.
      setDraft({ ...blank(), kind: draft.kind, disposedOn: draft.disposedOn });
    } finally {
      setBusy(false);
    }
  }

  function startEdit(entry: EggDisposition) {
    setEditing(entry);
    setEditDraft({
      disposedOn: entry.disposedOn.toISOString().slice(0, 10),
      quantity: String(entry.quantity),
      kind: entry.kind,
      contactId: entry.contactId ?? "",
      price: entry.price === undefined ? "" : (entry.price.cents / 100).toFixed(2),
      notes: entry.notes ?? "",
      override: entry.holdReason !== undefined,
      holdReason: entry.holdReason ?? "",
      graded: entry.graded === true,
      washed: entry.washed === true,
    });
    setErrors({});
  }

  function closeEdit() {
    setEditing(undefined);
    setEditDraft(undefined);
    setErrors({});
  }

  async function saveEdit() {
    if (editing === undefined || editDraft === undefined) return;

    const refusal = holdRefusal(editDraft);
    if (refusal !== undefined) {
      setErrors(refusal);
      return;
    }

    const result = await mutations.update(editing.id, fields(editDraft));
    if (!result.ok) {
      reportErrors(result.error);
      return;
    }

    show({ message: "Entry saved", tone: "success" });
    closeEdit();
  }

  async function removeEntry(entry: EggDisposition) {
    const who = contactName(entry.contactId);

    const confirmed = await confirmDelete({
      tier: "standard",
      recordName: `${KIND_LABEL[entry.kind]} ${entry.quantity}${who === undefined ? "" : ` — ${who}`}, ${formatDate(entry.disposedOn)}`,
      entity: "egg disposition",
      dependents: [],
      consequence: `The basket goes back up by ${entry.quantity}${entry.price === undefined ? "" : `, and ${formatMoney(entry.price)} comes off what the eggs have brought`}.`,
      action: "Delete",
    });
    if (!confirmed) return;

    if (editing?.id === entry.id) closeEdit();

    const result = await mutations.remove(entry.id);
    if (!result.ok) {
      show({ message: "Could not delete that entry", tone: "danger" });
      return;
    }

    show({
      message: "Entry deleted",
      action: { label: "Undo", onAct: () => void mutations.restoreRecord(entry.id) },
    });
  }

  const history = [...dispositions].sort(
    (left, right) => right.disposedOn.getTime() - left.disposedOn.getTime(),
  );

  if (loading) return <RecordsWait label="Loading dispositions…" />;

  /**
   * The thirty days, as one line of facts. What is left in the basket is in
   * the screen's header rather than here — this is the thirty days, not the
   * balance, and the two would be read as the same window.
   */
  const month30 = [
    `${byKind.get("kept") ?? 0} kept`,
    `${byKind.get("given") ?? 0} given`,
    `${byKind.get("sold") ?? 0} sold`,
    `${formatMoney(revenue)} brought in`,
  ].join(" · ");

  return (
    <div className="flex flex-col gap-density">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">Last 30 days: {month30}</p>
        <Button
          variant="primary"
          onClick={() => {
            setErrors({});
            setLogging(true);
          }}
        >
          <PlusIcon />
          Log where some went
        </Button>
      </div>

      {history.length === 0 ? (
        <EmptyState
          title="Nothing logged"
          detail="Optional. Log the ones sold or given away and the basket starts telling the truth."
        />
      ) : (
        <RowList label="Egg dispositions">
          {history.map((entry) => (
            <ListRow
              key={entry.id}
              lead={entry.quantity}
              title={KIND_LABEL[entry.kind]}
              line={[
                formatDate(entry.disposedOn),
                contactName(entry.contactId),
                entry.price === undefined ? undefined : formatMoney(entry.price),
                leavingLine(entry),
                entry.holdReason === undefined
                  ? undefined
                  : `Logged past a hold: ${entry.holdReason}`,
                entry.notes,
              ]}
              label={`Edit ${KIND_LABEL[entry.kind]} ${entry.quantity}, ${formatDate(entry.disposedOn)}`}
              onOpen={() => startEdit(entry)}
            />
          ))}
        </RowList>
      )}

      {/*
        Optional, and deliberately small: a date, a count, and one of three
        things that happened to them. It stays open after each entry — a
        dozen to the neighbor is usually followed by a dozen to somebody else.
      */}
      {!logging ? null : (
        <Modal
          placement="side"
          title="Log where some went"
          onClose={() => setLogging(false)}
          footer={
            <>
              <Button type="submit" form={formId} variant="primary" busy={busy}>
                Log it
              </Button>
              <Button onClick={() => setLogging(false)}>Done</Button>
            </>
          }
        >
          <form
            id={formId}
            onSubmit={(event) => void record(event)}
            className="flex flex-col gap-density"
          >
            <div className="grid grid-cols-2 gap-density">
              <TextInput
                label="When"
                type="date"
                required
                value={draft.disposedOn}
                error={errors["disposedOn"]}
                onChange={(event) => setDraft({ ...draft, disposedOn: event.target.value })}
              />
              <TextInput
                label="How many"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                numeric
                required
                value={draft.quantity}
                error={errors["quantity"]}
                onChange={(event) => setDraft({ ...draft, quantity: event.target.value })}
              />
            </div>
            <Select
              label="What happened"
              value={draft.kind}
              options={KIND_OPTIONS}
              // Said only while it is true: it goes when the read lands.
              error={errors["kind"] ?? (holdsReady ? undefined : errors["notReady"])}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  kind: event.target.value as EggDispositionKind,
                  // Dropped on the way out of a sale, so switching back and
                  // forth cannot leave a price on eggs that were given away.
                  price: event.target.value === "sold" ? draft.price : "",
                })
              }
            />
            <HoldGate
              holds={holdsFor(draft)}
              ended={endedFor(draft)}
              draft={draft}
              errors={errors}
              onChange={changeHold(setDraft)}
            />
            <Select
              label="Who"
              placeholder="Nobody in particular"
              options={[
                { value: "", label: "Nobody in particular" },
                ...contacts.map((contact) => ({ value: contact.id, label: contact.name })),
              ]}
              value={draft.contactId}
              error={errors["contactId"]}
              onChange={(event) => setDraft({ ...draft, contactId: event.target.value })}
            />
            <TextInput
              label="What it brought ($)"
              type="number"
              inputMode="decimal"
              step="0.01"
              min={0}
              numeric
              disabled={draft.kind !== "sold"}
              hint={
                draft.kind === "sold"
                  ? "The total for these eggs, not a price each."
                  : "Only a sale carries a price."
              }
              value={draft.price}
              error={errors["price"]}
              onChange={(event) => setDraft({ ...draft, price: event.target.value })}
            />
            <LeavingChecks draft={draft} onChange={setDraft} />
            <PermitNote
              draft={draft}
              sold={dispositions.filter((entry) => entry.kind === "sold").length}
            />
            <TextArea
              label="Note"
              rows={2}
              value={draft.notes}
              error={errors["notes"]}
              onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
            />
          </form>
        </Modal>
      )}

      {editDraft === undefined || editing === undefined ? null : (
        <Modal
          key={editing.id}
          placement="side"
          title={`Edit ${KIND_LABEL[editing.kind]} ${editing.quantity}`}
          description="Correct the count, the day, who, what they brought, or how they left."
          onClose={closeEdit}
          footer={
            <>
              <Button variant="primary" onClick={() => void saveEdit()}>
                Save changes
              </Button>
              <Button onClick={closeEdit}>Cancel</Button>
              <Button
                variant="danger"
                className="ml-auto"
                onClick={() => {
                  // The editor closes first, so the confirmation is the
                  // only dialog on screen.
                  const entry = editing;
                  closeEdit();
                  void removeEntry(entry);
                }}
              >
                Delete
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-density">
            <div className="grid grid-cols-2 gap-density">
              <TextInput
                label="When"
                type="date"
                value={editDraft.disposedOn}
                error={errors["disposedOn"]}
                onChange={(event) => setEditDraft({ ...editDraft, disposedOn: event.target.value })}
              />
              <TextInput
                label="How many"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                numeric
                value={editDraft.quantity}
                error={errors["quantity"]}
                onChange={(event) => setEditDraft({ ...editDraft, quantity: event.target.value })}
              />
            </div>
            <Select
              label="What happened"
              value={editDraft.kind}
              options={KIND_OPTIONS}
              // Said only while it is true: it goes when the read lands.
              error={errors["kind"] ?? (holdsReady ? undefined : errors["notReady"])}
              onChange={(event) =>
                setEditDraft({
                  ...editDraft,
                  kind: event.target.value as EggDispositionKind,
                  price: event.target.value === "sold" ? editDraft.price : "",
                })
              }
            />
            <HoldGate
              holds={holdsFor(editDraft)}
              ended={endedFor(editDraft)}
              draft={editDraft}
              errors={errors}
              onChange={changeHold(setEditDraft)}
            />
            <Select
              label="Who"
              options={[
                { value: "", label: "Nobody in particular" },
                ...contacts.map((contact) => ({ value: contact.id, label: contact.name })),
              ]}
              value={editDraft.contactId}
              error={errors["contactId"]}
              onChange={(event) => setEditDraft({ ...editDraft, contactId: event.target.value })}
            />
            <TextInput
              label="What it brought ($)"
              type="number"
              inputMode="decimal"
              step="0.01"
              min={0}
              numeric
              disabled={editDraft.kind !== "sold"}
              value={editDraft.price}
              error={errors["price"]}
              onChange={(event) => setEditDraft({ ...editDraft, price: event.target.value })}
            />
            <LeavingChecks draft={editDraft} onChange={setEditDraft} />
            <TextArea
              label="Note"
              rows={3}
              value={editDraft.notes}
              error={errors["notes"]}
              onChange={(event) => setEditDraft({ ...editDraft, notes: event.target.value })}
            />
          </div>
        </Modal>
      )}
    </div>
  );
}
