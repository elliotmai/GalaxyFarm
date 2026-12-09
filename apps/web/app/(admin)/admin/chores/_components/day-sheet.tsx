"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import { Check } from "@phosphor-icons/react/dist/ssr";

import Link from "next/link";
import { useState } from "react";

import {
  Button,
  EmptyState,
  Modal,
  PlusIcon,
  Section,
  Select,
  StatusChip,
  TextArea,
  TextInput,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";
import {
  dayKey,
  displayName,
  endOfDay,
  taskSchema,
  type Animal,
  type ChoreEntry,
  type ChoreTemplate,
  type Task,
  type Ulid,
  type Zone,
} from "@galaxy-farm/core";

import { toggleChore } from "@/lib/chores";
import { roundTargets, type FeedingRound } from "@/lib/feeding-rounds";
import { useEggHandoff } from "@/lib/use-egg-handoff";
import { useMutations } from "@/lib/local/mutations";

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

const BLANK: Draft = { title: "", detail: "", zoneId: "", animalId: "" };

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
}) {
  const tasks = useMutations<Task>("tasks", "tasks", taskSchema, propertyId, actorId);
  const confirmDelete = useConfirmDelete();
  const { show } = useToast();
  const eggHandoff = useEggHandoff();

  const [editing, setEditing] = useState<ChoreEntry | undefined>();
  const [draft, setDraft] = useState<Draft | undefined>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | undefined>();
  // Rows ticked moments ago, still drawn in their place while .gf-leave runs.
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());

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
        for (const stop of roundTargets(round).stops) {
          const result = await toggleChore(tasks, {
            entry: stop,
            template: undefined,
            date,
            at: new Date(),
            actorId,
          });
          if (!result.ok) failed = true;
        }
        if (failed) show({ message: "Could not change all of that feeding", tone: "danger" });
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
      if (dayKey(date) === dayKey(new Date())) {
        eggHandoff(entry, entry.completedAt !== undefined);
      }
    } finally {
      setBusy(undefined);
    }
  }

  function startCreate() {
    setEditing(undefined);
    setDraft(BLANK);
    setErrors({});
  }

  function startEdit(entry: ChoreEntry) {
    setEditing(entry);
    setDraft({
      title: entry.title,
      detail: entry.detail ?? "",
      zoneId: entry.zoneId ?? "",
      animalId: entry.animalId ?? "",
    });
    setErrors({});
  }

  async function save() {
    // A projected occurrence has nothing to save into — the form is read-only
    // in that case, and saving would silently write a second copy beside the
    // template's own.
    if (draft === undefined || readOnly) return;

    const fields = {
      title: draft.title.trim(),
      ...(draft.detail.trim() === "" ? {} : { detail: draft.detail.trim() }),
      ...(draft.zoneId === "" ? {} : { zoneId: draft.zoneId as Ulid }),
      ...(draft.animalId === "" ? {} : { animalId: draft.animalId as Ulid }),
    };

    // A chore written down for the day on screen is due at the end of it, the
    // same as one a template generated. Nothing here asks for a time, so
    // nothing here pretends to know one.
    const result =
      editing?.taskId === undefined
        ? await tasks.create({ ...fields, dueAt: endOfDay(date) })
        : await tasks.update(editing.taskId, fields);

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

    show({ message: editing === undefined ? "Chore added" : "Chore saved", tone: "success" });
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

  /** The one chip a row may carry: the most urgent thing true of it. */
  function chipFor(entry: ChoreEntry) {
    if (entry.completedAt !== undefined) {
      return <StatusChip kind="done" label={`Done ${timeLabel(entry.completedAt)}`} />;
    }
    if (entry.carriedOver) {
      return <StatusChip kind="overdue" label={`Owed from ${dateLabel(entry.dueAt)}`} />;
    }
    if (entry.overdue) return <StatusChip kind="overdue" />;
    return null;
  }

  /** The muted line: when, where, who, and whether it repeats. */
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
              finished
                ? "border-calm bg-calm text-panel"
                : entry.overdue
                  ? "border-danger text-danger"
                  : "border-edge text-transparent",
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
              <span
                className={`truncate font-semibold ${finished ? "text-muted line-through" : ""}`}
              >
                {entry.title}
              </span>
              <span className="truncate text-sm text-muted">{lineFor(entry)}</span>
            </span>
            {chipFor(entry)}
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => startEdit(entry)}
            className="flex min-h-[66px] min-w-0 flex-1 items-center gap-3 py-2 pr-4 text-left text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span
                className={`truncate font-semibold ${finished ? "text-muted line-through" : ""}`}
              >
                {entry.title}
              </span>
              <span className="truncate text-sm text-muted">{lineFor(entry)}</span>
            </span>
            {chipFor(entry)}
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
            <Button variant="primary" onClick={startCreate}>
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
                ? "No template fires on this day and nobody wrote anything down."
                : undefined
            }
            {...(entries.length === 0
              ? {
                  action: (
                    <Button variant="primary" onClick={startCreate}>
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
          title={editing === undefined ? "New chore" : editing.title}
          description={
            readOnly
              ? "From a template — change the template, or tick it and edit the record it leaves."
              : editing === undefined
                ? "A one-off for this day. Anything that repeats belongs in a template."
                : undefined
          }
          onClose={() => setDraft(undefined)}
          footer={
            readOnly ? (
              <Button onClick={() => setDraft(undefined)}>Close</Button>
            ) : (
              <>
                <Button variant="primary" onClick={() => void save()}>
                  {editing === undefined ? "Add chore" : "Save changes"}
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
