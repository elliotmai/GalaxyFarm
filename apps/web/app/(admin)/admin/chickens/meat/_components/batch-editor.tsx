"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from "react";

import { Button, Callout, Modal, Select, TextArea, TextInput } from "@galaxy-farm/ui";
import {
  fromDollars,
  hasTag,
  type Contact,
  type CrudError,
  type Money,
  type Ulid,
} from "@galaxy-farm/core";
import {
  DEFAULT_GROW_WEEKS,
  MEAT_BIRD_SOURCE,
  batchPlan,
  daysUntil,
  meatBatchSchema,
  type MeatBatch,
} from "@galaxy-farm/module-poultry";

import { fromDateInput, toDateInput } from "@/lib/date-input";
import {
  batchDay,
  batchDaysClash,
  batchNumbers,
  batchPlanLines,
  type BatchFigures,
} from "@/lib/meat-batch";
import { humanizeValidationMessage } from "@/lib/validation-message";

/**
 * The form for one batch of meat birds (POULTRY-R15, R16, R17).
 *
 * A batch is written down at three moments weeks apart: the order, the day
 * the chicks come, and the day they come back from the processor. So the
 * groups run in that order, only the name and the count are required, and a
 * day in the future is a plan until it comes.
 *
 * The processing day sits second, above the arrival, because the processor is
 * booked first and the other days hang off it. The plan under it is worked
 * out, never stored, and "Use these days" only fills the blanks. Once an
 * arrival day is in, the plan says how old the birds will be when they go, so
 * a processing day moved later shows against the days already entered. A day
 * that has gone by is never offered as a day to fill in.
 *
 * A save is checked here first, against the same schema the save uses, so a
 * refusal is said under its field and the first such field is given focus:
 * the buttons stay put at the foot of the form, and a message further up
 * would otherwise be off the screen.
 */

/** Every field as the input holds it. */
export interface BatchDraft {
  readonly name: string;
  readonly breed: string;
  readonly source: string;
  readonly orderedOn: string;
  readonly ordered: string;
  readonly processOn: string;
  readonly processorId: string;
  readonly growWeeks: string;
  readonly arrivedOn: string;
  readonly received: string;
  readonly deadOnArrival: string;
  readonly movedOutOn: string;
  readonly processed: string;
  readonly liveWeightLb: string;
  readonly dressedWeightLb: string;
  readonly chickCost: string;
  readonly feedCost: string;
  readonly processingCost: string;
  readonly notes: string;
}

export const BLANK_BATCH: BatchDraft = {
  name: "",
  breed: "",
  source: "",
  orderedOn: "",
  ordered: "",
  processOn: "",
  processorId: "",
  growWeeks: "",
  arrivedOn: "",
  received: "",
  deadOnArrival: "",
  movedOutOn: "",
  processed: "",
  liveWeightLb: "",
  dressedWeightLb: "",
  chickCost: "",
  feedCost: "",
  processingCost: "",
  notes: "",
};

const text = (value: string) => (value.trim() === "" ? undefined : value.trim());
const count = (value: number | undefined) => (value === undefined ? "" : String(value));
const dollars = (value: Money | undefined) =>
  value === undefined ? "" : (value.cents / 100).toFixed(2);

export function draftOf(batch: MeatBatch): BatchDraft {
  return {
    name: batch.name,
    breed: batch.breed ?? "",
    source: batch.source ?? "",
    orderedOn: toDateInput(batch.orderedOn),
    ordered: String(batch.ordered),
    processOn: toDateInput(batch.processOn),
    processorId: batch.processorId ?? "",
    growWeeks: count(batch.growWeeks),
    arrivedOn: toDateInput(batch.arrivedOn),
    received: count(batch.received),
    deadOnArrival: count(batch.deadOnArrival),
    movedOutOn: toDateInput(batch.movedOutOn),
    processed: count(batch.processed),
    liveWeightLb: count(batch.liveWeightLb),
    dressedWeightLb: count(batch.dressedWeightLb),
    chickCost: dollars(batch.chickCost),
    feedCost: dollars(batch.feedCost),
    processingCost: dollars(batch.processingCost),
    notes: batch.notes ?? "",
  };
}

/** A typed number: blank is nothing, and so is anything that is not a number. */
function numberOf(value: string): number | undefined {
  if (value.trim() === "") return undefined;
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** More than any batch costs, and far below where cents stop being exact. */
const MOST_DOLLARS = 1_000_000;
const COSTS = ["chickCost", "feedCost", "processingCost"] as const;

/**
 * What is wrong with a typed dollar amount that the schema cannot see,
 * because it only ever gets whole cents: a third decimal place, which would
 * be rounded away without a word, and an amount too large to be one.
 */
function moneyProblem(value: string): string | undefined {
  const amount = numberOf(value);
  if (amount === undefined) return value.trim() === "" ? undefined : "Enter an amount, like 12.34";
  if (Math.abs(amount) >= MOST_DOLLARS) return "Enter an amount under $1,000,000";
  const cents = Math.round(amount * 100);
  // Too fine to be cents, or so small it would be saved as nothing.
  if (Math.abs(amount * 100 - cents) > 1e-6 || (cents === 0 && amount !== 0)) {
    return "Enter dollars and cents, like 12.34";
  }
  return undefined;
}

/** The boxes that hold a number. */
type NumberKey =
  | "ordered"
  | "growWeeks"
  | "received"
  | "deadOnArrival"
  | "processed"
  | "liveWeightLb"
  | "dressedWeightLb"
  | "chickCost"
  | "feedCost"
  | "processingCost";

/** The boxes that only take a whole number. */
const WHOLE: ReadonlySet<NumberKey> = new Set([
  "ordered",
  "growWeeks",
  "received",
  "deadOnArrival",
  "processed",
]);

/** Said under a number box whose text the browser could not read as a number. */
function unreadLine(key: NumberKey): string {
  if (WHOLE.has(key)) return "Enter a whole number, like 24";
  if ((COSTS as readonly string[]).includes(key)) return "Enter an amount, like 12.34";
  return "Enter a number, like 24 or 24.5";
}

/** A typed dollar amount, in whole cents. Nothing when it cannot be one. */
function moneyOf(value: string): Money | undefined {
  const amount = numberOf(value);
  return amount === undefined || moneyProblem(value) !== undefined
    ? undefined
    : fromDollars(amount);
}

/**
 * The draft as the record's fields. A blank is `undefined`, which on an edit
 * clears the field, so emptying a box takes the value off the batch.
 */
export function fieldsOf(draft: BatchDraft) {
  return {
    name: draft.name.trim(),
    breed: text(draft.breed),
    source: text(draft.source),
    orderedOn: fromDateInput(draft.orderedOn),
    ordered: numberOf(draft.ordered),
    processOn: fromDateInput(draft.processOn),
    processorId: draft.processorId === "" ? undefined : (draft.processorId as Ulid),
    growWeeks: numberOf(draft.growWeeks),
    arrivedOn: fromDateInput(draft.arrivedOn),
    received: numberOf(draft.received),
    deadOnArrival: numberOf(draft.deadOnArrival),
    movedOutOn: fromDateInput(draft.movedOutOn),
    processed: numberOf(draft.processed),
    liveWeightLb: numberOf(draft.liveWeightLb),
    dressedWeightLb: numberOf(draft.dressedWeightLb),
    chickCost: moneyOf(draft.chickCost),
    feedCost: moneyOf(draft.feedCost),
    processingCost: moneyOf(draft.processingCost),
    notes: text(draft.notes),
  };
}

/** The record's own fields, which the form does not hold, so a draft can be checked. */
const RECORD_STAND_IN = {
  id: "0".repeat(26),
  propertyId: "0".repeat(26),
  createdAt: new Date(0),
  updatedAt: new Date(0),
};

export interface BatchProblems {
  /** What is wrong, by the field it is said under. */
  readonly fields: Readonly<Record<string, string>>;
  /** What is wrong that no field on the form can show. */
  readonly general: readonly string[];
}

/**
 * What the schema refuses in a draft, checked the way a save checks it, so
 * the form can take a message away as soon as the field is put right.
 */
export function batchProblems(draft: BatchDraft): BatchProblems {
  const parsed = meatBatchSchema.safeParse({ ...RECORD_STAND_IN, ...fieldsOf(draft) });
  const fields: Record<string, string> = {};
  const general: string[] = [];
  for (const key of COSTS) {
    const problem = moneyProblem(draft[key]);
    if (problem !== undefined) fields[key] = problem;
  }
  if (parsed.success) return { fields, general };

  for (const issue of parsed.error.issues) {
    const key = String(issue.path[0]);
    const message = humanizeValidationMessage(issue.message);
    // The first message for a field is the one to fix first.
    if (key in BLANK_BATCH) fields[key] ??= message;
    else general.push(message);
  }
  return { fields, general };
}

/** True when there is nothing to say about a draft. */
function clean(problems: BatchProblems): boolean {
  return Object.keys(problems.fields).length === 0 && problems.general.length === 0;
}

/** What a save that failed for another reason says, above the buttons. */
function failureLine(error: CrudError): string {
  if (error.kind === "not-found") {
    return "This batch is no longer here. It may have been deleted on another device. Close this and look at the list.";
  }
  if (error.kind === "forbidden") return "This sign-in is not allowed to change batches.";
  if (error.kind === "validation") {
    return "Something in this batch could not be saved. Refresh the page and try again.";
  }
  return "Could not save. Try again.";
}

/** One named group of fields: a real fieldset, so the legend is read with them. */
function Group({ legend, children }: { readonly legend: string; readonly children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-density">
      <legend className="mb-2 font-heading text-density font-semibold text-ink">{legend}</legend>
      <div className="flex flex-col gap-density sm:grid sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

export function BatchEditor({
  editing,
  initial,
  contacts,
  contactsLoading = false,
  onSave,
  onDelete,
  onClose,
}: {
  /** The batch being edited, or undefined for a new one. */
  readonly editing: MeatBatch | undefined;
  readonly initial: BatchDraft;
  readonly contacts: readonly Contact[];
  /** True until People has been read, so nobody is called gone too soon. */
  readonly contactsLoading?: boolean;
  /** Saves the draft. Resolves to why it was refused, or undefined when it went in. */
  readonly onSave: (draft: BatchDraft) => Promise<CrudError | undefined>;
  readonly onDelete: () => void;
  readonly onClose: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  // Nothing is flagged while a blank form is being filled in. After the first
  // refused save the fields are checked as they are typed.
  const [checking, setChecking] = useState(false);
  const [failure, setFailure] = useState<string | undefined>();
  // Counts the refused saves, so each one moves focus to what needs fixing.
  const [refusals, setRefusals] = useState(0);
  const body = useRef<HTMLDivElement>(null);
  const said = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (refusals === 0) return;
    const wrong = body.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (wrong !== null && wrong !== undefined) wrong.focus();
    else if (typeof said.current?.scrollIntoView === "function") {
      said.current.scrollIntoView({ block: "nearest" });
    }
  }, [refusals]);
  // A failed save stays said until the next try: typing does not bring back
  // a batch that was deleted on another device.
  const set = (patch: Partial<BatchDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
  };
  // The number boxes whose text the browser could not read. Such a box hands
  // back a blank, and a blank saved over a stored number would take it off.
  // Kept as it is typed, and read off the boxes again at each save.
  const [unread, setUnread] = useState<ReadonlySet<string>>(new Set());
  const markUnread = (key: NumberKey, bad: boolean) => {
    setUnread((current) => {
      if (current.has(key) === bad) return current;
      return new Set(bad ? [...current, key] : [...current].filter((other) => other !== key));
    });
  };
  // The weeks box says what is wrong with it once it has been left, without
  // waiting for a save: the plan under it is gone until it is put right.
  const [weeksLeft, setWeeksLeft] = useState(false);

  const live = batchProblems(draft);
  const errors: Readonly<Record<string, string>> = checking ? live.fields : {};
  const general = [...(checking ? live.general : []), ...(failure === undefined ? [] : [failure])];

  async function save() {
    setFailure(undefined);
    const unreadNow = new Set(
      [...(body.current?.querySelectorAll<HTMLInputElement>('input[type="number"]') ?? [])]
        .filter((input) => input.validity.badInput)
        .map((input) => input.name),
    );
    setUnread(unreadNow);
    // Checked here first: an amount the form cannot turn into cents never
    // reaches the save, where it would go in as a blank.
    if (unreadNow.size > 0 || !clean(live)) {
      setChecking(true);
      setRefusals((count) => count + 1);
      return;
    }
    setBusy(true);
    try {
      const refused = await onSave(draft);
      if (refused === undefined) return;
      setChecking(true);
      // A refusal the fields explain is said under them. Anything else is
      // said once, above the buttons.
      const explained = refused.kind === "validation" && Object.keys(live.fields).length > 0;
      if (!explained) setFailure(failureLine(refused));
      setRefusals((count) => count + 1);
    } catch {
      // The device's own store was not ready, or would not take the write.
      setFailure("Could not save. Try again.");
      setRefusals((count) => count + 1);
    } finally {
      setBusy(false);
    }
  }

  // The numbers are worked from what is typed so far. No order yet reads as
  // no birds, which only leaves the feed line out.
  const typed = fieldsOf(draft);
  const weeks = typed.growWeeks;
  // Weeks the schema would refuse, or text that is no number at all, make no
  // plan: a plan quietly worked on eight weeks beside a box that says three
  // would be read as a plan for three. The plan goes at once. The message
  // waits until the box is left, so 12 is not flagged at its first digit.
  const weeksWrong =
    unread.has("growWeeks") ||
    (weeks !== undefined && !(Number.isInteger(weeks) && weeks >= 4 && weeks <= 26));
  const figures: BatchFigures = {
    ...typed,
    ordered: typed.ordered ?? 0,
    growWeeks: weeksWrong ? undefined : weeks,
  };
  const now = new Date();
  const numbers = batchNumbers(figures);
  const planLines = weeksWrong ? [] : batchPlanLines(figures, now);
  const plan = batchPlan(figures);
  // Only a day still ahead is offered: a day gone by is a fact to type in,
  // not a plan to accept. The brooder day hangs off the arrival, so it is
  // filled only when the arrival is typed or is being filled with it, and
  // neither is filled where the save would then refuse the days as out of
  // order.
  const ahead = (day: Date) => daysUntil(day, now) >= 0;
  const fillArrival =
    plan !== undefined &&
    draft.arrivedOn === "" &&
    ahead(plan.arriveOn) &&
    (figures.orderedOn === undefined || daysUntil(plan.arriveOn, figures.orderedOn) >= 0) &&
    (figures.movedOutOn === undefined || daysUntil(figures.movedOutOn, plan.arriveOn) >= 0);
  const fillBrooder =
    plan !== undefined &&
    figures.processOn !== undefined &&
    draft.movedOutOn === "" &&
    ahead(plan.moveOutOn) &&
    daysUntil(figures.processOn, plan.moveOutOn) >= 0 &&
    (draft.arrivedOn !== "" || fillArrival);
  const fillable = planLines.length > 0 && !batchDaysClash(figures) && (fillArrival || fillBrooder);

  /** What a number box is given: its value, what is wrong with it, and its change. */
  const numberBox = (key: NumberKey) => {
    // Flagged after a refused save, like every field, and the weeks box as
    // soon as it has been left.
    const flagged = checking || (key === "growWeeks" && weeksLeft);
    const error = !flagged ? undefined : unread.has(key) ? unreadLine(key) : live.fields[key];
    return {
      name: key,
      value: draft[key],
      ...(error === undefined ? {} : { error }),
      // Every keystroke, where a change is only given when the value moves:
      // unreadable text typed into a blank box leaves the value blank.
      onInput: (event: FormEvent<HTMLInputElement>) =>
        markUnread(key, event.currentTarget.validity.badInput),
      onChange: (event: ChangeEvent<HTMLInputElement>) => set({ [key]: event.target.value }),
    };
  };

  // The processors in People, and whoever is already on the batch even if the
  // tag has since come off them.
  const processors = contacts.filter(
    (contact) => hasTag(contact, "processor") || contact.id === draft.processorId,
  );
  // A processor since deleted from People still has to show, or the batch
  // would keep a name nobody can see or take off.
  const listed = processors.some((contact) => contact.id === draft.processorId);
  const gone = !contactsLoading && draft.processorId !== "" && !listed;
  // Until People is read, the one on the batch has no name to show yet, and
  // the picker is held: its only other choice would take the processor off.
  const reading = contactsLoading && draft.processorId !== "" && !listed;
  // On the batch, in People, and no longer tagged: listed, and said why.
  const untagged = contacts.some(
    (contact) => contact.id === draft.processorId && !hasTag(contact, "processor"),
  );

  const number = {
    type: "number",
    inputMode: "numeric",
    min: 0,
    step: 1,
    numeric: true,
  } as const;
  const weight = { ...number, inputMode: "decimal", step: "any" } as const;
  const cost = { ...number, inputMode: "decimal", step: "0.01" } as const;

  return (
    <Modal
      placement="side"
      title={editing === undefined ? "Start a batch" : `Edit ${editing.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" busy={busy} onClick={() => void save()}>
            {editing === undefined ? "Start the batch" : "Save changes"}
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          {editing === undefined ? null : (
            <Button variant="danger" className="ml-auto" onClick={onDelete}>
              Delete
            </Button>
          )}
        </>
      }
    >
      <div ref={body} className="flex flex-col gap-6">
        <Group legend="The batch">
          <TextInput
            label="Name"
            required
            placeholder="Spring broilers"
            maxLength={120}
            value={draft.name}
            error={errors["name"]}
            onChange={(event) => set({ name: event.target.value })}
          />
          <TextInput
            label="Breed"
            placeholder="Cornish cross"
            maxLength={120}
            value={draft.breed}
            error={errors["breed"]}
            onChange={(event) => set({ breed: event.target.value })}
          />
          <TextInput {...number} label="Chicks ordered" required {...numberBox("ordered")} />
          <TextInput
            label="Ordered on"
            type="date"
            value={draft.orderedOn}
            error={errors["orderedOn"]}
            onChange={(event) => set({ orderedOn: event.target.value })}
          />
          <TextInput
            label="Ordered from"
            placeholder="The hatchery or the feed store"
            maxLength={160}
            value={draft.source}
            error={errors["source"]}
            onChange={(event) => set({ source: event.target.value })}
          />
        </Group>

        <Group legend="Processing day">
          <TextInput
            label="Processing day"
            type="date"
            hint="Book it first. The other days are worked back from it."
            value={draft.processOn}
            error={errors["processOn"]}
            onChange={(event) => set({ processOn: event.target.value })}
          />
          <Select
            label="Processor"
            hint={
              contactsLoading
                ? "Reading People…"
                : gone
                  ? "This processor is no longer in People. Pick another, or Not recorded."
                  : untagged
                    ? "This one is no longer tagged Processor in People. Keep them, or pick another."
                    : processors.length === 0
                      ? "No one in People is tagged Processor yet."
                      : "From People tagged Processor."
            }
            options={[
              { value: "", label: "Not recorded" },
              ...processors.map((contact) => ({ value: contact.id, label: contact.name })),
              ...(gone ? [{ value: draft.processorId, label: "No longer in People" }] : []),
              ...(reading ? [{ value: draft.processorId, label: "Reading People…" }] : []),
            ]}
            disabled={reading}
            value={draft.processorId}
            error={errors["processorId"]}
            onChange={(event) => set({ processorId: event.target.value })}
          />
          <TextInput
            {...number}
            label="Weeks to grow"
            placeholder={String(DEFAULT_GROW_WEEKS)}
            hint={`Cornish cross are ready at 6 to 8 weeks. Blank plans on ${DEFAULT_GROW_WEEKS}.`}
            {...numberBox("growWeeks")}
            onBlur={() => setWeeksLeft(true)}
          />
        </Group>

        {plan === undefined || figures.processOn === undefined || planLines.length === 0 ? null : (
          <Callout
            tone="neutral"
            title={`Working back from ${batchDay(figures.processOn)}`}
            actions={
              fillable ? (
                <Button
                  onClick={() =>
                    set({
                      arrivedOn: fillArrival ? toDateInput(plan.arriveOn) : draft.arrivedOn,
                      movedOutOn: fillBrooder ? toDateInput(plan.moveOutOn) : draft.movedOutOn,
                    })
                  }
                >
                  Use these days
                </Button>
              ) : undefined
            }
          >
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {planLines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-muted">
              These are planning figures. Your birds and your feed may differ.
            </p>
            <a
              className="inline-flex min-h-target items-center text-sm text-action underline"
              href={MEAT_BIRD_SOURCE.href}
              target="_blank"
              rel="noreferrer"
            >
              {MEAT_BIRD_SOURCE.label}, {MEAT_BIRD_SOURCE.from}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </Callout>
        )}

        <Group legend="Arrival and brooder">
          <TextInput
            label="Chicks arrive"
            type="date"
            hint="The day they come, which starts the brooder."
            value={draft.arrivedOn}
            error={errors["arrivedOn"]}
            onChange={(event) => set({ arrivedOn: event.target.value })}
          />
          <TextInput
            label="Out of the brooder"
            type="date"
            value={draft.movedOutOn}
            error={errors["movedOutOn"]}
            onChange={(event) => set({ movedOutOn: event.target.value })}
          />
          <TextInput
            {...number}
            label="Chicks in the box"
            hint="Every chick that came, dead ones included."
            {...numberBox("received")}
          />
          <TextInput
            {...number}
            label="Dead on arrival"
            hint="Count them the day they come. A hatchery claim needs it."
            {...numberBox("deadOnArrival")}
          />
        </Group>

        <Group legend="Back from the processor">
          <TextInput
            {...number}
            label="Birds processed"
            hint="Entering it finishes the batch."
            {...numberBox("processed")}
          />
          <TextInput
            {...weight}
            label="Live weight (lb)"
            hint="The whole batch together."
            {...numberBox("liveWeightLb")}
          />
          <TextInput
            {...weight}
            label="Dressed weight (lb)"
            hint="The whole batch together."
            {...numberBox("dressedWeightLb")}
          />
        </Group>

        <Group legend="What it cost">
          <TextInput {...cost} label="Chicks ($)" {...numberBox("chickCost")} />
          <TextInput {...cost} label="Feed ($)" {...numberBox("feedCost")} />
          <TextInput {...cost} label="Processing ($)" {...numberBox("processingCost")} />
        </Group>

        {numbers.length === 0 ? null : (
          <Callout tone="neutral" title="What it comes to">
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {numbers.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </Callout>
        )}

        <TextArea
          label="Notes"
          rows={3}
          placeholder="Losses along the way, how they did, what to change next time"
          value={draft.notes}
          error={errors["notes"]}
          onChange={(event) => set({ notes: event.target.value })}
        />

        {/* Always here, so what is put in it after a save is read out. */}
        <div ref={said} role="alert">
          {general.length === 0 ? null : (
            <div className="rounded-md border border-danger bg-panel p-3 text-sm text-danger">
              <p className="font-semibold">This batch was not saved</p>
              {general.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
