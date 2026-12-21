"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import { Check } from "@phosphor-icons/react/dist/ssr";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import {
  Button,
  EmptyState,
  Modal,
  PlusIcon,
  readHashValue,
  Section,
  Select,
  setHashValue,
  TextArea,
  TextInput,
  useConfirmDelete,
  useHashSnapshot,
  useToast,
} from "@galaxy-farm/ui";
import {
  addCalendarDays,
  choreTemplateSchema,
  dayKey,
  displayName,
  endOfDay,
  startOfDay,
  taskSchema,
  type Animal,
  type ChoreEntry,
  type ChoreTemplate,
  type Recurrence,
  type Task,
  type Ulid,
  type Zone,
} from "@galaxy-farm/core";

import { describeRecurrence, tickToast, toggleChore } from "@/lib/chores";
import { fromDateInput, toDateInput } from "@/lib/date-input";
import { roundTargets, type FeedingRound } from "@/lib/feeding-rounds";
import { useEggHandoff } from "@/lib/use-egg-handoff";
import { useMutations } from "@/lib/local/mutations";

/** A person a chore can be given to. The page supplies the list; see `ChoresScreen`. */
export interface ChorePerson {
  readonly id: Ulid;
  readonly name: string;
}

/**
 * One day's chores, with the tick that finishes them (spec §6).
 *
 * The tick is the whole screen. Each chore is one row — a large round tick
 * the full height of the row on the left, the title and one line of facts,
 * and at most one chip — rather than a card with a button the width of it.
 * The tick stays big because the hand doing the ticking is in a glove and the
 * screen is often a kiosk on a post, and a row that is only tappable on a
 * 16px square is a row people stop ticking. The rest of the row opens the
 * chore, where editing and deleting now live.
 *
 * Ticking a chore that came from a template is what *writes* it: the sheet is
 * derived until somebody finishes something, and then the finished thing
 * becomes a record with a time and a name on it. Nothing writes a row for work
 * that has not happened.
 */

interface Draft {
  readonly title: string;
  readonly detail: string;
  readonly zoneId: string;
  readonly animalId: string;
}

function draftOf(entry: ChoreEntry): Draft {
  return {
    title: entry.title,
    detail: entry.detail ?? "",
    zoneId: entry.zoneId ?? "",
    animalId: entry.animalId ?? "",
  };
}

function timeLabel(date: Date): string {
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function dateLabel(date: Date): string {
  return date.toLocaleDateString("en-US", { day: "numeric", month: "short" });
}

/**
 * The part of the day an open chore waits for (audit: "morning/evening
 * groups"). Read from its due time, which every chore carries: a morning
 * round is due by the morning deadline, an evening one by the evening
 * deadline, and a chore written down for the day is due at its end, so it
 * is listed under "Any time". A carried-over chore is "Owed" above them all.
 */
type PartOfDay = "owed" | "morning" | "evening" | "anytime";

const PART_LABEL: Readonly<Record<PartOfDay, string>> = {
  owed: "Owed from earlier",
  morning: "Morning",
  evening: "Evening",
  anytime: "Any time today",
};

const PART_ORDER: readonly PartOfDay[] = ["owed", "morning", "evening", "anytime"];

function partOf(entry: ChoreEntry): PartOfDay {
  if (entry.carriedOver) return "owed";
  if (entry.dueAt.getHours() === 23) return "anytime";
  return entry.dueAt.getHours() < 13 ? "morning" : "evening";
}

/** How long a ticked row stays in its place while it slides out (the .gf-leave run). */
const LEAVE_MS = 260;

export function DaySheet({
  entries,
  rounds,
  templates,
  zones,
  animals,
  date,
  dayName,
  propertyId,
  actorId,
  onAdd,
}: {
  readonly entries: readonly ChoreEntry[];
  /** The trips behind each feeding round on the list, by the round's id. */
  readonly rounds?: ReadonlyMap<string, FeedingRound> | undefined;
  readonly templates: readonly ChoreTemplate[];
  readonly zones: readonly Zone[];
  readonly animals: readonly Animal[];
  readonly date: Date;
  readonly dayName: string;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  /** Opens the one Add chore form, which lives on the Chores screen. */
  readonly onAdd: () => void;
}) {
  const tasks = useMutations<Task>("tasks", "tasks", taskSchema, propertyId, actorId);
  const confirmDelete = useConfirmDelete();
  const { show } = useToast();
  const eggHandoff = useEggHandoff();
  const hash = useHashSnapshot();

  const [editing, setEditing] = useState<ChoreEntry | undefined>();
  const [draft, setDraft] = useState<Draft | undefined>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | undefined>();
  // Rows ticked moments ago, still drawn in their place while .gf-leave runs.
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());

  /**
   * A chore linked from Today (`#chore=<id>`) opens here once it is on this
   * day's sheet. The key is dropped straight away, so a refresh or Back does
   * not open the same chore again.
   */
  useEffect(() => {
    const id = readHashValue(hash, "chore");
    if (id === undefined) return;
    const entry = entries.find((candidate) => candidate.id === id);
    if (entry !== undefined) {
      setEditing(entry);
      setDraft(draftOf(entry));
      setErrors({});
    }
    setHashValue("chore", undefined);
  }, [hash, entries]);

  /**
   * The open entry has no record behind it.
   *
   * Which makes the dialog a detail view rather than a form: what it shows
   * belongs to the template, and editing the copy would change one day while
   * leaving every other day saying the old thing.
   */
  const readOnly = editing !== undefined && editing.taskId === undefined;

  const zoneName = (id: Ulid | undefined) =>
    id === undefined ? undefined : zones.find((zone) => zone.id === id)?.name;
  const animalName = (id: Ulid | undefined) => {
    if (id === undefined) return undefined;
    const animal = animals.find((candidate) => candidate.id === id);
    return animal === undefined ? undefined : displayName(animal);
  };

  async function toggle(entry: ChoreEntry) {
    if (entry.completedAt === undefined) {
      setLeaving((was) => new Set(was).add(entry.id));
      window.setTimeout(() => {
        setLeaving((was) => {
          const next = new Set(was);
          next.delete(entry.id);
          return next;
        });
      }, LEAVE_MS);
    }
    const round = rounds?.get(entry.id);
    if (round !== undefined) {
      setBusy(entry.id);
      try {
        // The whole round: every pen still open, or all of them back to open.
        let failed = false;
        const { stops, done } = roundTargets(round);
        const written = [];
        for (const stop of stops) {
          const result = await toggleChore(tasks, {
            entry: stop,
            template: undefined,
            date,
            at: new Date(),
            actorId,
          });
          if (result.ok) written.push({ entry: stop, task: result.value });
          else failed = true;
        }
        if (failed) show({ message: "Could not change all of that feeding", tone: "danger" });
        // Undo puts back the pens this tap changed, and no others.
        else show(tickToast(tasks, entry.title, done, written));
      } finally {
        setBusy(undefined);
      }
      return;
    }

    setBusy(entry.id);
    try {
      const result = await toggleChore(tasks, {
        entry,
        template: templates.find((candidate) => candidate.id === entry.templateId),
        date,
        at: new Date(),
        actorId,
      });

      if (!result.ok) {
        show({ message: "Could not change that chore", tone: "danger" });
        return;
      }
      // Ticking off today's egg round opens the egg count. Another day's is
      // catching up the record, not a basket in hand, so it opens nothing.
      const handed =
        dayKey(date) === dayKey(new Date()) && eggHandoff(entry, entry.completedAt !== undefined);
      if (!handed) {
        show(
          tickToast(tasks, entry.title, entry.completedAt === undefined, [
            { entry, task: result.value },
          ]),
        );
      }
    } finally {
      setBusy(undefined);
    }
  }

  function startEdit(entry: ChoreEntry) {
    setEditing(entry);
    setDraft(draftOf(entry));
    setErrors({});
  }

  async function save() {
    // A projected occurrence has nothing to save into — the form is read-only
    // in that case, and saving would silently write a second copy beside the
    // template's own.
    if (draft === undefined || readOnly || editing?.taskId === undefined) return;

    const fields = {
      title: draft.title.trim(),
      ...(draft.detail.trim() === "" ? {} : { detail: draft.detail.trim() }),
      ...(draft.zoneId === "" ? {} : { zoneId: draft.zoneId as Ulid }),
      ...(draft.animalId === "" ? {} : { animalId: draft.animalId as Ulid }),
    };

    const result = await tasks.update(editing.taskId, fields);

    if (!result.ok) {
      setErrors(
        result.error.kind === "validation"
          ? Object.fromEntries(
              result.error.issues.map((issue) => [
                String(issue.path[0]),
                humanizeValidationMessage(issue.message),
              ]),
            )
          : { title: "Could not save. Check the fields and try again." },
      );
      return;
    }

    show({ message: "Chore saved", tone: "success" });
    setDraft(undefined);
    setEditing(undefined);
  }

  async function remove(entry: ChoreEntry) {
    if (entry.taskId === undefined) return;

    const confirmed = await confirmDelete({
      // Standard tier: one chore, nothing hangs off it, and the toast puts it
      // straight back (§4.5 clause 3).
      tier: "standard",
      recordName: entry.title,
      entity: "chore",
      // Nothing hangs off one chore. The template that made it is not a
      // dependent — it outlives the chore rather than being touched by it.
      dependents: [],
      ...(entry.templateId === undefined
        ? {}
        : {
            consequence:
              "The template that generated it stays, so it will be back on its next day. Turn the template off to stop it for good.",
          }),
    });
    if (!confirmed) return;

    const result = await tasks.remove(entry.taskId);
    if (!result.ok) {
      show({ message: "Could not delete that chore", tone: "danger" });
      return;
    }

    const taskId = entry.taskId;
    show({
      message: `${entry.title} deleted`,
      action: { label: "Undo", onAct: () => void tasks.restoreRecord(taskId) },
    });
  }

  // A row ticked a moment ago stays in its open place until it has left, so
  // the slide is seen and the row then arrives in Done.
  const open = entries.filter((entry) => entry.completedAt === undefined || leaving.has(entry.id));
  const done = entries.filter((entry) => entry.completedAt !== undefined && !leaving.has(entry.id));
  const parts = PART_ORDER.map((part) => ({
    part,
    items: open.filter((entry) => partOf(entry) === part),
  })).filter((group) => group.items.length > 0);

  /**
   * The status (Done, Owed since, Late): text under the name, not a chip beside
   * it, so a long name wraps instead of being cut off (audit B15, C16).
   */
  function statusFor(entry: ChoreEntry): string | undefined {
    if (entry.completedAt !== undefined) return `Done ${timeLabel(entry.completedAt)}`;
    if (entry.carriedOver) return `Owed since ${dateLabel(entry.dueAt)}`;
    return entry.overdue ? "Late" : undefined;
  }

  /** The line under a name: the status, in red while it is owed, then the facts. */
  function under(entry: ChoreEntry) {
    const status = statusFor(entry);
    const facts = lineFor(entry);
    return (
      <span className="text-sm text-muted">
        {status === undefined ? null : entry.completedAt === undefined ? (
          <span className="font-semibold text-danger">{status}</span>
        ) : (
          status
        )}
        {status !== undefined && facts !== "" ? " · " : null}
        {facts}
      </span>
    );
  }

  /** The muted facts: when, where, who, and whether it repeats. */
  function lineFor(entry: ChoreEntry): string {
    return [
      // A due time worth saying is one finer than "the end of the day" — a
      // feeding round, or a template that names a part of the day. The 23rd
      // hour is the end-of-day deadline every chore has anyway.
      entry.carriedOver || entry.dueAt.getHours() === 23
        ? undefined
        : `By ${timeLabel(entry.dueAt)}`,
      zoneName(entry.zoneId),
      animalName(entry.animalId),
      // A feeding round comes from the plans, so it is neither.
      rounds?.has(entry.id) === true
        ? undefined
        : entry.templateId === undefined
          ? "One-off"
          : "Repeating",
      entry.detail,
    ]
      .filter((part): part is string => part !== undefined && part !== "")
      .join(" · ");
  }

  const row = (entry: ChoreEntry) => {
    const finished = entry.completedAt !== undefined;

    return (
      <li
        key={entry.id}
        className={`flex items-stretch bg-panel ${leaving.has(entry.id) ? "gf-leave" : ""}`}
      >
        {/*
          The tick: the row's full height and a wide column of its own.
          Gloves, a kiosk on a post, and rain — a 16px checkbox is not a thing
          anybody hits on the third try either.
        */}
        <button
          type="button"
          aria-pressed={finished}
          aria-label={finished ? `Undo ${entry.title}` : `Mark ${entry.title} done`}
          disabled={busy === entry.id}
          onClick={() => void toggle(entry)}
          className="flex w-16 shrink-0 items-center justify-center hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action disabled:opacity-60"
        >
          <span
            aria-hidden="true"
            className={[
              "flex h-9 w-9 items-center justify-center rounded-full border-2",
              finished ? "border-calm bg-calm text-panel" : "border-edge text-transparent",
            ].join(" ")}
          >
            <Check aria-hidden size={18} weight="bold" />
          </span>
        </button>
        {rounds?.has(entry.id) === true ? (
          // A feeding round opens the Feed page: every pen, what goes out
          // there, and a tick for each.
          <Link
            href="/admin/feed"
            aria-label={`${entry.title}: pens and amounts`}
            className="flex min-h-[66px] min-w-0 flex-1 items-center gap-3 py-2 pr-4 text-left text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className={`font-semibold ${finished ? "text-muted line-through" : ""}`}>
                {entry.title}
              </span>
              {under(entry)}
            </span>
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => startEdit(entry)}
            className="flex min-h-[66px] min-w-0 flex-1 items-center gap-3 py-2 pr-4 text-left text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className={`font-semibold ${finished ? "text-muted line-through" : ""}`}>
                {entry.title}
              </span>
              {under(entry)}
            </span>
          </button>
        )}
      </li>
    );
  };

  const list = (items: readonly ChoreEntry[], label: string) => (
    <ul
      aria-label={label}
      className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel"
    >
      {items.map(row)}
    </ul>
  );

  return (
    <div className="flex flex-col gap-density">
      <Section
        title="Still to do"
        description="Ticked off, a chore keeps the time and the name of whoever finished it."
        actions={
          <span className="block">
            <Button variant="primary" onClick={onAdd}>
              <PlusIcon />
              Add chore
            </Button>
          </span>
        }
      >
        {open.length === 0 ? (
          <EmptyState
            title={entries.length === 0 ? "Nothing on the list" : "All done"}
            detail={
              entries.length === 0
                ? "No repeating chore comes up on this day and nobody wrote anything down."
                : undefined
            }
            {...(entries.length === 0
              ? {
                  action: (
                    <Button variant="primary" onClick={onAdd}>
                      Add chore
                    </Button>
                  ),
                }
              : {})}
          />
        ) : (
          <div className="flex flex-col gap-3">
            {parts.map((group) => (
              <div key={group.part} className="flex flex-col gap-1.5">
                <h3 className="gf-label px-1">
                  {PART_LABEL[group.part]} · {group.items.length}
                </h3>
                {list(group.items, `${dayName} — ${PART_LABEL[group.part].toLowerCase()}`)}
              </div>
            ))}
          </div>
        )}
      </Section>

      {done.length === 0 ? null : (
        <Section title="Done" description={`${done.length} finished`}>
          {list(done, `${dayName} — done`)}
        </Section>
      )}

      {draft === undefined ? null : (
        <Modal
          key={editing?.id ?? "new"}
          placement="side"
          title={editing?.title ?? ""}
          description={
            readOnly
              ? "From a template — change the template, or tick it and edit the record it leaves."
              : undefined
          }
          onClose={() => setDraft(undefined)}
          footer={
            readOnly ? (
              <Button onClick={() => setDraft(undefined)}>Close</Button>
            ) : (
              <>
                <Button variant="primary" onClick={() => void save()}>
                  Save changes
                </Button>
                <Button onClick={() => setDraft(undefined)}>Cancel</Button>
                {editing?.taskId === undefined ? null : (
                  // Closed first, so the confirmation is the only dialog.
                  <Button
                    variant="danger"
                    className="ml-auto"
                    onClick={() => {
                      const entry = editing;
                      setDraft(undefined);
                      setEditing(undefined);
                      void remove(entry);
                    }}
                  >
                    Delete
                  </Button>
                )}
              </>
            )
          }
        >
          <TextInput
            label="What needs doing"
            required
            value={draft.title}
            error={errors["title"]}
            disabled={readOnly}
            onChange={(event) => setDraft({ ...draft, title: event.target.value })}
          />
          <TextArea
            label="Detail"
            rows={3}
            hint="What a housesitter would need to do it right."
            value={draft.detail}
            disabled={readOnly}
            onChange={(event) => setDraft({ ...draft, detail: event.target.value })}
          />
          <Select
            label="Zone"
            value={draft.zoneId}
            disabled={readOnly}
            options={[
              { value: "", label: "Anywhere on the place" },
              ...zones
                .filter((zone) => zone.active)
                .map((zone) => ({ value: zone.id, label: zone.name })),
            ]}
            onChange={(event) => setDraft({ ...draft, zoneId: event.target.value })}
          />
          <Select
            label="Animal"
            value={draft.animalId}
            disabled={readOnly}
            options={[
              { value: "", label: "Not about one animal" },
              ...animals
                .filter((animal) => animal.status === "active")
                .map((animal) => ({ value: animal.id, label: displayName(animal) })),
            ]}
            onChange={(event) => setDraft({ ...draft, animalId: event.target.value })}
          />
        </Modal>
      )}
    </div>
  );
}

type Repeats = "never" | "daily" | "weekly" | "monthly";
type When = "today" | "tomorrow" | "date";

const REPEAT_OPTIONS: readonly { readonly value: Repeats; readonly label: string }[] = [
  { value: "never", label: "Never" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
];

interface AddDraft {
  readonly title: string;
  readonly when: When;
  /** The day typed in, as YYYY-MM-DD, when `when` is "date". */
  readonly day: string;
  readonly repeats: Repeats;
  /** `""` means nobody in particular. */
  readonly personId: string;
  readonly detail: string;
  readonly zoneId: string;
  readonly animalId: string;
}

/** The day the form means, or `undefined` for a typed day that is not a date. */
function dayFor(draft: Pick<AddDraft, "when" | "day">, today: Date): Date | undefined {
  if (draft.when === "today") return today;
  if (draft.when === "tomorrow") return addCalendarDays(today, 1);
  return fromDateInput(draft.day);
}

/**
 * What a repeating chore's template records, taken from the day picked.
 *
 * A template has no start date, so the day only says which weekday or which
 * day of the month it comes round on. Daily has no such day.
 */
function recurrenceFor(
  repeats: Exclude<Repeats, "never">,
  day: Date,
): { readonly recurrence: Recurrence; readonly recurrenceDays: readonly number[] } {
  if (repeats === "weekly") return { recurrence: "weekly", recurrenceDays: [day.getDay()] };
  if (repeats === "monthly") return { recurrence: "monthly", recurrenceDays: [day.getDate()] };
  return { recurrence: "daily", recurrenceDays: [] };
}

/**
 * The one Add chore form (audit B21): what, when, how often, and who.
 *
 * "Never" writes a one-off task for the day chosen. Any repeat writes a chore
 * template, the same record the Repeating tab edits, so it is the one place a
 * chore is ever created from. A template cannot name a person yet, so Who is
 * off for a repeat and says why.
 */
export function AddChoreModal({
  propertyId,
  actorId,
  zones,
  animals,
  people,
  onClose,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly zones: readonly Zone[];
  readonly animals: readonly Animal[];
  /** Left out until the page supplies the list, and then Who is not drawn. */
  readonly people?: readonly ChorePerson[] | undefined;
  readonly onClose: () => void;
}) {
  const tasks = useMutations<Task>("tasks", "tasks", taskSchema, propertyId, actorId);
  const templates = useMutations<ChoreTemplate>(
    "choreTemplates",
    "choreTemplates",
    choreTemplateSchema,
    propertyId,
    actorId,
  );
  const { show } = useToast();

  const [draft, setDraft] = useState<AddDraft>(() => ({
    title: "",
    when: "today",
    day: toDateInput(addCalendarDays(startOfDay(new Date()), 1)),
    repeats: "never",
    personId: "",
    detail: "",
    zoneId: "",
    animalId: "",
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  // A second tap before the first save lands would write the chore twice.
  const saving = useRef(false);

  const today = startOfDay(new Date());
  const day = dayFor(draft, today);
  const repeating = draft.repeats !== "never";
  // What the rule will say before it is saved, the same check the template
  // editor makes. Undefined while the day is not a day yet.
  const rule =
    day === undefined || draft.repeats === "never" ? undefined : recurrenceFor(draft.repeats, day);
  let repeatHint = "One chore, on the day above.";
  if (repeating) {
    repeatHint =
      rule === undefined
        ? "Pick the day above to see the rule."
        : `${describeRecurrence(rule)}${draft.repeats === "daily" ? "" : ". The day above sets the weekday or the day of the month."}`;
  }

  async function save() {
    if (day === undefined) {
      setErrors({ day: "Pick the day it is for." });
      return;
    }
    if (saving.current) return;
    saving.current = true;

    const shared = {
      title: draft.title.trim(),
      ...(draft.detail.trim() === "" ? {} : { detail: draft.detail.trim() }),
      ...(draft.zoneId === "" ? {} : { zoneId: draft.zoneId as Ulid }),
      ...(draft.animalId === "" ? {} : { animalId: draft.animalId as Ulid }),
    };

    const { repeats } = draft;
    // A chore for one day is due at the end of it, the same as one a template
    // generates. Nothing here asks for a time, so nothing pretends to know one.
    const result =
      repeats === "never"
        ? await tasks.create({
            ...shared,
            dueAt: endOfDay(day),
            ...(draft.personId === "" ? {} : { assignedTo: draft.personId as Ulid }),
          })
        : await templates.create({ ...shared, ...recurrenceFor(repeats, day), active: true });

    if (!result.ok) {
      saving.current = false;
      setErrors(
        result.error.kind === "validation"
          ? Object.fromEntries(
              result.error.issues.map((issue) => [
                String(issue.path[0]),
                humanizeValidationMessage(issue.message),
              ]),
            )
          : { title: "Could not save. Check the fields and try again." },
      );
      return;
    }

    show({
      message: repeats === "never" ? "Chore added" : "Repeating chore added",
      tone: "success",
    });
    onClose();
  }

  return (
    <Modal
      placement="side"
      title="Add chore"
      description="One chore on one day, or a chore that comes round again."
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={() => void save()}>
            Add chore
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <TextInput
        label="What needs doing"
        required
        value={draft.title}
        error={errors["title"]}
        onChange={(event) => setDraft({ ...draft, title: event.target.value })}
      />
      <Select
        label="When"
        value={draft.when}
        options={[
          { value: "today", label: "Today" },
          { value: "tomorrow", label: "Tomorrow" },
          { value: "date", label: "On a date" },
        ]}
        onChange={(event) => setDraft({ ...draft, when: event.target.value as When })}
      />
      {draft.when === "date" ? (
        <TextInput
          label="Which day"
          type="date"
          required
          value={draft.day}
          error={errors["day"]}
          onChange={(event) => setDraft({ ...draft, day: event.target.value })}
        />
      ) : null}
      <Select
        label="Repeats"
        value={draft.repeats}
        options={REPEAT_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
        hint={repeatHint}
        onChange={(event) => setDraft({ ...draft, repeats: event.target.value as Repeats })}
      />
      {people === undefined ? null : (
        <Select
          label="Who"
          value={draft.personId}
          disabled={repeating}
          hint={repeating ? "A repeating chore cannot name a person yet." : undefined}
          options={[
            { value: "", label: "Nobody in particular" },
            ...people.map((person) => ({ value: person.id, label: person.name })),
          ]}
          onChange={(event) => setDraft({ ...draft, personId: event.target.value })}
        />
      )}
      <TextArea
        label="Detail"
        rows={3}
        hint="What a housesitter would need to do it right."
        value={draft.detail}
        onChange={(event) => setDraft({ ...draft, detail: event.target.value })}
      />
      <Select
        label="Zone"
        value={draft.zoneId}
        options={[
          { value: "", label: "Anywhere on the place" },
          ...zones
            .filter((zone) => zone.active)
            .map((zone) => ({ value: zone.id, label: zone.name })),
        ]}
        onChange={(event) => setDraft({ ...draft, zoneId: event.target.value })}
      />
      <Select
        label="Animal"
        value={draft.animalId}
        options={[
          { value: "", label: "Not about one animal" },
          ...animals
            .filter((animal) => animal.status === "active")
            .map((animal) => ({ value: animal.id, label: displayName(animal) })),
        ]}
        onChange={(event) => setDraft({ ...draft, animalId: event.target.value })}
      />
    </Modal>
  );
}
