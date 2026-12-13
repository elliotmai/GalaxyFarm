import {
  addCalendarDays,
  isSameDay,
  taskFromTemplate,
  TIME_OF_DAY_DEADLINES,
  TIME_OF_DAY_LABELS,
  type ChoreEntry,
  type ChoreTemplate,
  type CrudError,
  type Recurrence,
  type Result,
  type Task,
  type TimeOfDay,
  type Ulid,
} from "@galaxy-farm/core";

import type { Mutations } from "@/lib/local/mutations";

/**
 * Chores, either side of the domain (spec §6, §12).
 *
 * Ticking one off lives here rather than in a screen because two surfaces do
 * it — the chores page and the dashboard card — and §12 asks for every
 * frequent action to be within two taps of wherever you already are. Two
 * copies of it would be two chances to write the un-tick wrongly, and the
 * un-tick is the subtle half.
 *
 * The recurrence readers below are here for the plainer reason that they are
 * logic rather than markup: what somebody typed into a box, and what a stored
 * rule means in a sentence.
 */

/**
 * "Today", "Yesterday", or the day named in full.
 *
 * The three near days get words because that is what somebody stepping back
 * one screen is looking for; anything further away gets its name, because
 * "three days ago" is a sum and a date is not.
 */
export function dayLabel(date: Date, today: Date): string {
  if (isSameDay(date, today)) return "Today";
  if (isSameDay(date, addCalendarDays(today, -1))) return "Yesterday";
  if (isSameDay(date, addCalendarDays(today, 1))) return "Tomorrow";

  return date.toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "long" });
}

export const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/** The recurrences that actually put something on a day sheet today. */
export const GENERATING_RECURRENCES: readonly Recurrence[] = ["daily", "weekly", "monthly"];

/**
 * "1, 15" → `[1, 15]`.
 *
 * Keeps only the days a month can have, drops duplicates, and sorts — so a
 * box typed into in a hurry becomes a rule rather than a validation error.
 */
export function parseMonthDays(input: string): number[] {
  const days = input
    .split(/[,\s]+/)
    .map((part) => Number.parseInt(part, 10))
    .filter((day) => Number.isInteger(day) && day >= 1 && day <= 31);

  return [...new Set(days)].sort((left, right) => left - right);
}

/**
 * What a template's rule means, in one line.
 *
 * A rule that fires on nothing says so. Weekly with no weekday ticked and
 * monthly with no day typed both validate — the schema has no opinion on an
 * empty array — and both then sit in the list producing nothing at all, which
 * reads as the feature being broken rather than the rule being unfinished.
 */
export function describeRecurrence(
  template: Pick<ChoreTemplate, "recurrence" | "recurrenceDays">,
): string {
  switch (template.recurrence) {
    case "daily":
      return "Every day";
    case "weekly":
      return template.recurrenceDays.length === 0
        ? "Weekly — no day chosen, so it never fires"
        : `Every ${template.recurrenceDays.map((day) => WEEKDAY_NAMES[day] ?? "?").join(", ")}`;
    case "monthly":
      return template.recurrenceDays.length === 0
        ? "Monthly — no day chosen, so it never fires"
        : `On the ${template.recurrenceDays.join(", ")} of each month`;
    case "once":
      return "One-off — add it on the day instead";
    case "seasonal":
      return "Seasonal — not generated yet";
  }
}

/**
 * What choosing a part of the day means, deadline included.
 *
 * The deadline is said out loud because it is the surprising half: "morning"
 * reads as a preference until the form says the chore counts late after
 * eleven. Night's deadline is the end of the day, which is what no time at
 * all already means — so it says so rather than inventing "11:59 pm".
 */
export function describeTimeOfDay(timeOfDay: TimeOfDay): string {
  const { hour, minute } = TIME_OF_DAY_DEADLINES[timeOfDay];
  const label = TIME_OF_DAY_LABELS[timeOfDay];
  if (hour === 23) return `${label} — due by the end of the day`;

  const onTwelveHourClock = ((hour + 11) % 12) + 1;
  const minutes = minute === 0 ? "" : `:${String(minute).padStart(2, "0")}`;
  return `${label} — late after ${onTwelveHourClock}${minutes} ${hour < 12 ? "am" : "pm"}`;
}

/**
 * A day's chores arranged for a board somebody works through (spec §4.4).
 *
 * The sections are the parts of the day, read off `dueAt` — the deadlines
 * land at 11, 14 and 20, so the boundaries sit just past them. Night's
 * deadline *is* the end of the day, the same moment every untimed chore is
 * due, so the two share the last section honestly rather than pretending to
 * tell them apart. Anything owed from an earlier day leads, because it is
 * already late.
 *
 * Flat within a section, deliberately: on a one-screen kiosk board every
 * heading costs a row, and who a chore is about already reads off the chore
 * itself — the ration in a feed's title, the animal or pen on its line. The
 * finished ones sink to the bottom of their section, keeping due order on
 * either side of the line — what is left to do reads from the top, and the
 * ticked ones stay visible as the record of the round.
 */
export interface ChoreBoardSection {
  readonly label: string;
  readonly entries: readonly ChoreEntry[];
}

const BOARD_SECTIONS = [
  "Owed from earlier",
  "Morning",
  "Midday",
  "Evening",
  "Night & any time",
] as const;

function boardSectionOf(entry: ChoreEntry): (typeof BOARD_SECTIONS)[number] {
  if (entry.carriedOver) return "Owed from earlier";
  const hour = entry.dueAt.getHours();
  if (hour < 12) return "Morning";
  if (hour < 15) return "Midday";
  if (hour < 21) return "Evening";
  return "Night & any time";
}

export function groupChoresForBoard(entries: readonly ChoreEntry[]): ChoreBoardSection[] {
  const sections = new Map<string, ChoreEntry[]>();

  for (const entry of entries) {
    const section = boardSectionOf(entry);
    const list = sections.get(section) ?? [];
    list.push(entry);
    sections.set(section, list);
  }

  return BOARD_SECTIONS.filter((label) => sections.has(label)).map((label) => {
    const list = sections.get(label) as ChoreEntry[];
    return {
      label,
      entries: [
        ...list.filter((entry) => entry.completedAt === undefined),
        ...list.filter((entry) => entry.completedAt !== undefined),
      ],
    };
  });
}

export interface ChoreToggleInput {
  readonly entry: ChoreEntry;
  /** Needed only when the entry has no stored row yet. */
  readonly template?: ChoreTemplate | undefined;
  /** The day being shown, which is not always today. */
  readonly date: Date;
  readonly at: Date;
  readonly actorId: Ulid;
}

/**
 * Finish a chore, or put it back.
 *
 * Three cases, and the first is the one that matters. An entry with no row
 * behind it is an occurrence a template projected: finishing it writes the row
 * *already complete*, rather than writing an empty one and immediately
 * updating it. One patch instead of two — which is one thing to carry out of a
 * barn on one bar of signal, and no window in which a crash leaves a chore
 * that exists but was never done.
 *
 * Un-ticking names the fields explicitly. A patch carries the fields that
 * changed, and a key that is merely absent is not a change: dropping them
 * would leave the chore reading as done on every other device on the farm.
 */
export async function toggleChore(
  tasks: Mutations<Task>,
  { entry, template, date, at, actorId }: ChoreToggleInput,
): Promise<Result<Task, CrudError>> {
  if (entry.taskId === undefined) {
    // An occurrence a template projected. The template is the record behind
    // it, and the row it becomes is built from the template rather than from
    // the entry so a title edited since this sheet rendered goes in right.
    if (entry.templateId !== undefined) {
      if (template === undefined) {
        return {
          ok: false,
          error: { kind: "not-found", entity: "choreTemplates", id: entry.templateId },
        };
      }

      return tasks.create({
        ...taskFromTemplate(template, date),
        completedAt: at,
        completedBy: actorId,
      });
    }

    // An occurrence with no record behind it at all — a feeding trip, which is
    // a sum over however many plans landed on it. There is nothing to look up,
    // and nothing to look up *from*: the entry already is the row. `sourceKey`
    // is what keeps the occurrence from reappearing beside the row it became.
    return tasks.create({
      sourceKey: entry.id,
      title: entry.title,
      ...(entry.detail === undefined ? {} : { detail: entry.detail }),
      dueAt: entry.dueAt,
      ...(entry.zoneId === undefined ? {} : { zoneId: entry.zoneId }),
      ...(entry.animalId === undefined ? {} : { animalId: entry.animalId }),
      completedAt: at,
      completedBy: actorId,
    });
  }

  return tasks.update(
    entry.taskId,
    entry.completedAt === undefined
      ? { completedAt: at, completedBy: actorId }
      : { completedAt: undefined, completedBy: undefined },
  );
}

/**
 * What a tick says at the bottom edge, with its Undo (decision 99).
 *
 * Undo puts each row back as its entry showed it: a tick comes off, and an
 * un-tick gets its own time and name back, not a new one. `key` keeps it to
 * one toast however many ticks are made, so a run of them never stacks up
 * over the list.
 */
export function tickToast(
  tasks: Mutations<Task>,
  title: string,
  done: boolean,
  written: readonly { readonly entry: ChoreEntry; readonly task: Task }[],
) {
  return {
    message: `${title}: ${done ? "done" : "not done"}`,
    tone: "success" as const,
    key: "tick",
    action: {
      label: "Undo",
      onAct: () => {
        for (const { entry, task } of written) {
          void tasks.update(task.id, {
            completedAt: entry.completedAt,
            completedBy: entry.completedBy,
          });
        }
      },
    },
  };
}

/**
 * Whether a chore is the egg round — "Collect eggs", "Collect chicken eggs",
 * "Gather the eggs".
 *
 * Read off the title because that is all a chore says about itself: there is
 * no kind on a task or a template, and the egg round is whatever the farm
 * chose to call it. Ticking one on a kiosk board opens Egg Quick-Entry, so
 * the count is taken while the basket is still in hand.
 */
export function isEggCollectionChore(entry: Pick<ChoreEntry, "title">): boolean {
  const title = entry.title.toLowerCase();
  return /\beggs?\b/.test(title) && /\b(collect|gather|pick)/.test(title);
}

/**
 * Where Egg Quick-Entry may hand back to once the count is logged.
 *
 * The screens a chore is ticked on — the kiosk boards, the home screen and
 * the chores page — and `hive`, which is not a path: it means the screen was
 * opened inside Hive (the fridge board or a Hive widget) and closing it is
 * Hive's to do. Anything else in the `from` parameter is ignored, so the link
 * can never be pointed off this site.
 */
export const EGG_RETURN_BOARDS = [
  "/kiosk/chores",
  "/kiosk/housesitter",
  "/admin",
  "/admin/chores",
  "hive",
] as const;

export type EggReturn = (typeof EGG_RETURN_BOARDS)[number];

export function eggReturnBoard(from: string | undefined): EggReturn | undefined {
  return EGG_RETURN_BOARDS.find((board) => board === from);
}

/** Egg Quick-Entry, opened from `from` so it can hand back there. */
export function eggEntryHref(from: string | undefined): string {
  const back = eggReturnBoard(from);
  return back === undefined ? "/kiosk/eggs" : `/kiosk/eggs?from=${back}`;
}
