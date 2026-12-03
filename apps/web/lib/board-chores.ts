import { and, eq, isNull } from "drizzle-orm";

import {
  choreTemplateSchema,
  CHORE_WEATHER,
  dayKey,
  endOfDay,
  taskSchema,
  timeOfDayDeadline,
  TIMES_OF_DAY,
  TIME_OF_DAY_DEADLINES,
  type ChoreTemplate,
  type ChoreWeather,
  type Task,
  type TimeOfDay,
  type Ulid,
  type Zone,
} from "@galaxy-farm/core";
import { repositoryFor, users, type Database } from "@galaxy-farm/infra-db";

import { apiTokenDeviceId, type ApiToken } from "@/lib/api-token-store";
import { resolveTimeZone } from "@/lib/board-api";
import { keyedId } from "@/lib/board-groups";
import { describeRecurrence } from "@/lib/chores";
import { database } from "@/lib/credential-store";
import { fromWallClock, wallClock } from "@/lib/farm-time";
import { tombstoned, writeRecords, type RecordWrite } from "@/lib/server-write";
import { propertyFor } from "@/lib/weather-service";

/**
 * Managing the farm's chores through the board API (spec §4.3 "Connected
 * apps", §6), for Hive's chatbot: the repeating chores (templates) and the
 * one-off chores somebody wrote down, with adding, changing, rescheduling,
 * assigning, pausing and deleting them — what the Chores page's day sheet and
 * templates panel do.
 *
 * Feeding is not here, on purpose: the feeding rounds are worked out from the
 * feeding plans (§2, "derived, never typed twice"), so a feeding is changed on
 * the Feed page, never as a chore. Every chore made here is a template or a
 * task, and shows on the day sheet as its own line.
 *
 * Only a person signed in to Hive who is an owner or member may change chores
 * (`groupAccess`, as the breeding groups). Every write goes through
 * `writeRecords`, so it reaches every screen on its next pull, stamped
 * `hive:<user>`. Each takes `dryRun`; a create takes `key` and `at`, and the
 * id is worked out from them, so the same write twice adds one chore.
 */

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/;
const REPEATS = ["daily", "weekly", "monthly"] as const;
type Repeat = (typeof REPEATS)[number];

const live = <T extends { readonly deletedAt?: Date | undefined }>(record: T) =>
  record.deletedAt === undefined;
const norm = (value: string | undefined) => (value ?? "").trim().toLowerCase();

function validDay(day: string): boolean {
  if (!DAY.test(day)) return false;
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

const isTimeOfDay = (value: unknown): value is TimeOfDay =>
  typeof value === "string" && (TIMES_OF_DAY as readonly string[]).includes(value);
const isWeather = (value: unknown): value is ChoreWeather =>
  typeof value === "string" && (CHORE_WEATHER as readonly string[]).includes(value);
const isRepeat = (value: unknown): value is Repeat =>
  typeof value === "string" && (REPEATS as readonly string[]).includes(value);

/**
 * When a one-off chore on `day` is due, as a real instant: the end of the
 * day, or the part of the day's deadline — the same rule as the day sheet's
 * form and a template's occurrence (`templateDueAt`).
 */
export function oneOffDueAt(day: string, timeOfDay: TimeOfDay | undefined, timeZone: string): Date {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const local = new Date(y, m - 1, d, 12);
  return fromWallClock(
    timeOfDay === undefined ? endOfDay(local) : timeOfDayDeadline(local, timeOfDay),
    timeZone,
  );
}

/** The part of the day a one-off chore's due time is the deadline of, if any. */
export function timeOfDayOf(dueAt: Date, timeZone: string): TimeOfDay | undefined {
  const wall = wallClock(dueAt, timeZone);
  const found = TIMES_OF_DAY.find((part) => {
    const { hour, minute } = TIME_OF_DAY_DEADLINES[part];
    return wall.getHours() === hour && wall.getMinutes() === minute;
  });
  // Night's deadline is the end of the day, which is also "any time".
  return found === "night" ? undefined : found;
}

/** Weekdays 0–6 for weekly, month days 1–31 for monthly; sorted, no repeats. */
function cleanDays(repeat: Repeat, days: unknown): number[] | string {
  if (repeat === "daily") return [];
  if (!Array.isArray(days) || days.length === 0)
    return repeat === "weekly"
      ? "Say which weekdays (0 is Sunday)."
      : "Say which days of the month.";
  const [low, high] = repeat === "weekly" ? [0, 6] : [1, 31];
  if (!days.every((day) => Number.isInteger(day) && day >= low && day <= high))
    return repeat === "weekly"
      ? "Weekdays go from 0 (Sunday) to 6 (Saturday)."
      : "Days of the month go from 1 to 31.";
  return [...new Set(days as number[])].sort((a, b) => a - b);
}

/* ------------------------------------------------------------------------
 * The farm's people and places, for assigning and placing a chore
 * ---------------------------------------------------------------------- */

interface Person {
  readonly id: string;
  readonly name: string;
  readonly role: string;
}

/** Who a chore can be assigned to: owners, members and housesitters who are active. */
async function people(propertyId: Ulid, db: Database): Promise<Person[]> {
  const rows = await db
    .select({ id: users.id, name: users.name, role: users.role, active: users.active })
    .from(users)
    .where(and(eq(users.propertyId, propertyId), isNull(users.deletedAt)));
  return rows
    .filter((row) => row.active && ["owner", "member", "housesitter"].includes(row.role))
    .map(({ id, name, role }) => ({ id, name, role }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** A record named by id or name, case aside: the one, or why not. */
function pickNamed<T extends { readonly id: string; readonly name: string }>(
  list: readonly T[],
  want: string,
  what: string,
): T | string {
  const w = norm(want);
  const exact = list.filter((item) => item.id.toLowerCase() === w || norm(item.name) === w);
  const hits = exact.length > 0 ? exact : list.filter((item) => norm(item.name).includes(w));
  if (hits.length === 1) return hits[0]!;
  if (hits.length === 0)
    return `No ${what} matches "${want}". ${what[0]!.toUpperCase()}${what.slice(1)}s: ${list.map((item) => item.name).join(", ") || "none"}.`;
  return `More than one ${what} matches "${want}": ${hits.map((item) => item.name).join(", ")}. Say which.`;
}

/* ------------------------------------------------------------------------
 * Reading
 * ---------------------------------------------------------------------- */

export interface BoardRepeatingChore {
  readonly id: string;
  readonly title: string;
  readonly detail: string | null;
  readonly repeat: string;
  readonly days: readonly number[];
  /** "Every Monday, Thursday", as the Chores page says it. */
  readonly when: string;
  readonly timeOfDay: TimeOfDay | null;
  readonly weather: ChoreWeather | null;
  readonly zone: string | null;
  readonly active: boolean;
}

export interface BoardOneOffChore {
  readonly id: string;
  readonly title: string;
  readonly detail: string | null;
  readonly dueOn: string;
  readonly timeOfDay: TimeOfDay | null;
  readonly zone: string | null;
  readonly assignedTo: { readonly id: string; readonly name: string } | null;
  readonly done: boolean;
}

export interface BoardChoreList {
  /** Today, `YYYY-MM-DD` on the farm. */
  readonly date: string;
  readonly repeating: readonly BoardRepeatingChore[];
  /** Not done yet (any day), or due today or later. */
  readonly oneOff: readonly BoardOneOffChore[];
  readonly people: readonly Person[];
  readonly zones: readonly { readonly id: string; readonly name: string }[];
}

interface Loaded {
  readonly timeZone: string;
  readonly templates: ChoreTemplate[];
  readonly tasks: Task[];
  readonly zones: Zone[];
  readonly people: Person[];
}

async function load(propertyId: Ulid, db: Database): Promise<Loaded> {
  const [property, templates, tasks, zones, folks] = await Promise.all([
    propertyFor(propertyId, db),
    repositoryFor<ChoreTemplate>(db, "choreTemplates").list({ propertyId }),
    repositoryFor<Task>(db, "tasks").list({ propertyId }),
    repositoryFor<Zone>(db, "zones").list({ propertyId }),
    people(propertyId, db),
  ]);
  return {
    timeZone: resolveTimeZone(property?.timezone),
    templates: templates.filter(live),
    // Written-down chores only: a ticked occurrence or feeding trip is a
    // record of the day, not a chore to manage.
    tasks: tasks.filter(
      (task) => live(task) && task.templateId === undefined && task.sourceKey === undefined,
    ),
    zones: zones.filter(live),
    people: folks,
  };
}

const zoneName = (zones: readonly Zone[], id: string | undefined) =>
  id === undefined ? null : (zones.find((zone) => zone.id === id)?.name ?? null);

function repeatingOut(template: ChoreTemplate, zones: readonly Zone[]): BoardRepeatingChore {
  return {
    id: template.id,
    title: template.title,
    detail: template.detail ?? null,
    repeat: template.recurrence,
    days: template.recurrenceDays,
    when: describeRecurrence(template),
    timeOfDay: template.timeOfDay ?? null,
    weather: template.weather ?? null,
    zone: zoneName(zones, template.zoneId),
    active: template.active,
  };
}

function oneOffOut(task: Task, loaded: Loaded): BoardOneOffChore {
  const who = loaded.people.find((person) => person.id === task.assignedTo);
  return {
    id: task.id,
    title: task.title,
    detail: task.detail ?? null,
    dueOn: dayKey(wallClock(task.dueAt, loaded.timeZone)),
    timeOfDay: timeOfDayOf(task.dueAt, loaded.timeZone) ?? null,
    zone: zoneName(loaded.zones, task.zoneId),
    assignedTo:
      task.assignedTo === undefined
        ? null
        : { id: task.assignedTo, name: who?.name ?? "Someone no longer on the farm" },
    done: task.completedAt !== undefined,
  };
}

export async function boardChoreList(
  token: ApiToken,
  now: Date,
  db: Database = database(),
): Promise<BoardChoreList> {
  const loaded = await load(token.propertyId, db);
  const date = dayKey(wallClock(now, loaded.timeZone));
  const oneOff = loaded.tasks
    .map((task) => oneOffOut(task, loaded))
    .filter((task) => !task.done || task.dueOn >= date)
    .sort((a, b) =>
      a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : a.title.localeCompare(b.title),
    )
    .slice(0, 200);
  return {
    date,
    repeating: loaded.templates
      .map((template) => repeatingOut(template, loaded.zones))
      .sort((a, b) => Number(b.active) - Number(a.active) || a.title.localeCompare(b.title)),
    oneOff,
    people: loaded.people,
    zones: loaded.zones
      .map((zone) => ({ id: zone.id, name: zone.name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/* ------------------------------------------------------------------------
 * Writing
 * ---------------------------------------------------------------------- */

export type ChoreWriteOutcome<T> =
  | ({ readonly ok: true; readonly saved: boolean } & T)
  | { readonly ok: false; readonly error: string };

type ChoreOut =
  | { readonly kind: "repeating"; readonly chore: BoardRepeatingChore }
  | { readonly kind: "oneOff"; readonly chore: BoardOneOffChore };

export interface NewChoreInput {
  readonly title: string;
  readonly detail?: string | undefined;
  /** Absent for a one-off chore. */
  readonly repeat?: string | undefined;
  readonly days?: unknown;
  /** One-off: `YYYY-MM-DD`, today when not said. */
  readonly dueOn?: string | undefined;
  readonly timeOfDay?: string | undefined;
  readonly weather?: string | undefined;
  /** A zone by id or name. */
  readonly zone?: string | undefined;
  /** One-off: a person by id or name. */
  readonly assignee?: string | undefined;
  readonly key?: string | undefined;
  readonly at?: number | undefined;
  readonly dryRun?: boolean | undefined;
}

function keyProblem(input: { key?: string | undefined; at?: number | undefined }) {
  if (input.key !== undefined && !/^[A-Za-z0-9_-]{8,80}$/.test(input.key))
    return "That key will not do.";
  if (
    input.at !== undefined &&
    (!Number.isInteger(input.at) || input.at < 0 || input.at > 0xffffffffffff)
  )
    return "That time will not do.";
  return undefined;
}

function textProblem(title: string | undefined, detail: string | undefined) {
  if (title !== undefined && (title === "" || title.length > 120))
    return "A chore needs a title of up to 120 characters.";
  if ((detail?.length ?? 0) > 2000) return "Keep the detail under 2000 characters.";
  return undefined;
}

export async function createBoardChore(
  token: ApiToken,
  input: NewChoreInput,
  now: Date,
  db: Database = database(),
): Promise<ChoreWriteOutcome<ChoreOut>> {
  const problem = keyProblem(input);
  if (problem !== undefined) return { ok: false, error: problem };
  const title = (input.title ?? "").trim();
  const detail = input.detail?.trim() || undefined;
  const text = textProblem(title, detail);
  if (text !== undefined) return { ok: false, error: text };
  if (input.timeOfDay !== undefined && !isTimeOfDay(input.timeOfDay))
    return { ok: false, error: "The part of the day is morning, midday, evening or night." };
  const timeOfDay = input.timeOfDay as TimeOfDay | undefined;

  const propertyId = token.propertyId;
  const loaded = await load(propertyId, db);
  let zoneId: Ulid | undefined;
  if (input.zone !== undefined && input.zone.trim() !== "") {
    const zone = pickNamed(loaded.zones, input.zone, "place");
    if (typeof zone === "string") return { ok: false, error: zone };
    zoneId = zone.id;
  }

  const at = input.at ?? now.getTime();
  const id = keyedId(input.key, at, 0);
  const deviceId = apiTokenDeviceId(token);

  if (input.repeat !== undefined) {
    if (!isRepeat(input.repeat))
      return { ok: false, error: "A repeating chore repeats daily, weekly or monthly." };
    if (input.assignee !== undefined)
      return { ok: false, error: "Only a one-off chore can be assigned to someone." };
    if (input.dueOn !== undefined)
      return { ok: false, error: "A repeating chore has days, not a due day." };
    if (input.weather !== undefined && !isWeather(input.weather))
      return { ok: false, error: `Weather is one of: ${CHORE_WEATHER.join(", ")}.` };
    const days = cleanDays(input.repeat, input.days);
    if (typeof days === "string") return { ok: false, error: days };

    const repo = repositoryFor<ChoreTemplate>(db, "choreTemplates");
    const already = await repo.findById(id);
    if (already !== undefined)
      return {
        ok: true,
        saved: false,
        kind: "repeating",
        chore: repeatingOut(already, loaded.zones),
      };
    const template: ChoreTemplate = {
      id,
      propertyId,
      createdAt: now,
      updatedAt: now,
      title,
      recurrence: input.repeat,
      recurrenceDays: days,
      active: true,
      ...(detail === undefined ? {} : { detail }),
      ...(timeOfDay === undefined ? {} : { timeOfDay }),
      ...(input.weather === undefined ? {} : { weather: input.weather as ChoreWeather }),
      ...(zoneId === undefined ? {} : { zoneId }),
    };
    if (!choreTemplateSchema.safeParse(template).success)
      return { ok: false, error: "That chore could not be saved." };
    const out = { kind: "repeating" as const, chore: repeatingOut(template, loaded.zones) };
    if (input.dryRun === true) return { ok: true, saved: false, ...out };
    const saved = await writeRecords(
      db,
      propertyId,
      deviceId,
      [{ entity: "choreTemplates", operation: "create", recordId: id, after: template }],
      now,
    );
    return saved.ok ? { ok: true, saved: true, ...out } : saved;
  }

  if (input.days !== undefined) return { ok: false, error: "Only a repeating chore has days." };
  if (input.weather !== undefined)
    return { ok: false, error: "Only a repeating chore can wait for the weather." };
  const dueOn = input.dueOn ?? dayKey(wallClock(now, loaded.timeZone));
  if (!validDay(dueOn)) return { ok: false, error: "Give the day as YYYY-MM-DD." };
  let assignedTo: Ulid | undefined;
  if (input.assignee !== undefined && input.assignee.trim() !== "") {
    const person = pickNamed(loaded.people, input.assignee, "person");
    if (typeof person === "string") return { ok: false, error: person };
    assignedTo = person.id as Ulid;
  }

  const repo = repositoryFor<Task>(db, "tasks");
  const already = await repo.findById(id);
  if (already !== undefined)
    return { ok: true, saved: false, kind: "oneOff", chore: oneOffOut(already, loaded) };
  const task: Task = {
    id,
    propertyId,
    createdAt: now,
    updatedAt: now,
    title,
    dueAt: oneOffDueAt(dueOn, timeOfDay, loaded.timeZone),
    ...(detail === undefined ? {} : { detail }),
    ...(zoneId === undefined ? {} : { zoneId }),
    ...(assignedTo === undefined ? {} : { assignedTo }),
  };
  if (!taskSchema.safeParse(task).success)
    return { ok: false, error: "That chore could not be saved." };
  const out = { kind: "oneOff" as const, chore: oneOffOut(task, loaded) };
  if (input.dryRun === true) return { ok: true, saved: false, ...out };
  const saved = await writeRecords(
    db,
    propertyId,
    deviceId,
    [{ entity: "tasks", operation: "create", recordId: id, after: task }],
    now,
  );
  return saved.ok ? { ok: true, saved: true, ...out } : saved;
}

/**
 * A change to one chore. A field left out stays as it is; `null` clears
 * detail, timeOfDay, weather, zone and assignee.
 */
export interface ChoreChangeInput {
  readonly title?: string | undefined;
  readonly detail?: string | null | undefined;
  readonly repeat?: string | undefined;
  readonly days?: unknown;
  readonly dueOn?: string | undefined;
  readonly timeOfDay?: string | null | undefined;
  readonly weather?: string | null | undefined;
  readonly zone?: string | null | undefined;
  readonly assignee?: string | null | undefined;
  /** Repeating: false pauses it, true starts it again. */
  readonly active?: boolean | undefined;
  /** Delete the chore (a repeating one's past chores stay). */
  readonly remove?: boolean | undefined;
  readonly dryRun?: boolean | undefined;
}

export type ChoreChangeOut = ChoreOut & {
  readonly removed: boolean;
  /** What changed, in words: "title", "day", "assignee"... */
  readonly changed: readonly string[];
};

/** Set `field` to `value`, or take it off the record when undefined. */
function setOrClear<T extends object>(record: T, field: string, value: unknown): T {
  const next = { ...record } as Record<string, unknown>;
  if (value === undefined) delete next[field];
  else next[field] = value;
  return next as T;
}

export async function changeBoardChore(
  token: ApiToken,
  id: string,
  input: ChoreChangeInput,
  now: Date,
  db: Database = database(),
): Promise<ChoreWriteOutcome<ChoreChangeOut> | { readonly ok: false; readonly notFound: true }> {
  if (!ULID.test(id)) return { ok: false, notFound: true };
  const propertyId = token.propertyId;
  const loaded = await load(propertyId, db);
  const template = loaded.templates.find((t) => t.id === id);
  const task = template === undefined ? loaded.tasks.find((t) => t.id === id) : undefined;
  if (template === undefined && task === undefined) return { ok: false, notFound: true };
  const deviceId = apiTokenDeviceId(token);

  const title = input.title?.trim();
  const detail = input.detail === null ? null : input.detail?.trim();
  const text = textProblem(title, detail ?? undefined);
  if (text !== undefined) return { ok: false, error: text };
  if (input.timeOfDay !== undefined && input.timeOfDay !== null && !isTimeOfDay(input.timeOfDay))
    return { ok: false, error: "The part of the day is morning, midday, evening or night." };

  let zoneId: Ulid | null | undefined;
  if (input.zone === null || input.zone?.trim() === "") zoneId = null;
  else if (input.zone !== undefined) {
    const zone = pickNamed(loaded.zones, input.zone, "place");
    if (typeof zone === "string") return { ok: false, error: zone };
    zoneId = zone.id;
  }

  const changed: string[] = [];
  const write = <T extends object>(
    entity: string,
    before: T,
    after: T,
    remove: boolean,
  ): RecordWrite =>
    remove
      ? {
          entity,
          operation: "delete",
          recordId: id as Ulid,
          before,
          after: tombstoned(before, token.id, "Deleted through Hive", now),
        }
      : {
          entity,
          operation: "update",
          recordId: id as Ulid,
          before,
          after: { ...after, updatedAt: now },
        };

  if (template !== undefined) {
    if (input.dueOn !== undefined)
      return {
        ok: false,
        error: "A repeating chore has days, not a due day. Change its days instead.",
      };
    if (input.assignee !== undefined)
      return { ok: false, error: "Only a one-off chore can be assigned to someone." };
    let next: ChoreTemplate = template;
    if (input.remove !== true) {
      if (title !== undefined && title !== template.title) {
        next = { ...next, title };
        changed.push("title");
      }
      if (detail !== undefined && (detail || undefined) !== template.detail) {
        next = setOrClear(next, "detail", detail || undefined);
        changed.push("detail");
      }
      if (input.repeat !== undefined || input.days !== undefined) {
        const repeat = input.repeat ?? template.recurrence;
        if (!isRepeat(repeat))
          return { ok: false, error: "A repeating chore repeats daily, weekly or monthly." };
        const days = cleanDays(
          repeat,
          input.days ?? (repeat === template.recurrence ? template.recurrenceDays : undefined),
        );
        if (typeof days === "string") return { ok: false, error: days };
        if (repeat !== template.recurrence || days.join() !== template.recurrenceDays.join()) {
          next = { ...next, recurrence: repeat, recurrenceDays: days };
          changed.push("days");
        }
      }
      if (input.timeOfDay !== undefined && (input.timeOfDay ?? undefined) !== template.timeOfDay) {
        next = setOrClear(next, "timeOfDay", input.timeOfDay ?? undefined);
        changed.push("part of the day");
      }
      if (input.weather !== undefined) {
        if (input.weather !== null && !isWeather(input.weather))
          return { ok: false, error: `Weather is one of: ${CHORE_WEATHER.join(", ")}.` };
        if ((input.weather ?? undefined) !== template.weather) {
          next = setOrClear(next, "weather", input.weather ?? undefined);
          changed.push("weather");
        }
      }
      if (zoneId !== undefined && (zoneId ?? undefined) !== template.zoneId) {
        next = setOrClear(next, "zoneId", zoneId ?? undefined);
        changed.push("place");
      }
      if (input.active !== undefined && input.active !== template.active) {
        next = { ...next, active: input.active };
        changed.push(input.active ? "started again" : "paused");
      }
      // Sent again after it was saved: nothing left to do, and that is fine.
      if (changed.length === 0)
        return input.dryRun === true
          ? { ok: false, error: "Nothing to change." }
          : {
              ok: true,
              saved: false,
              kind: "repeating",
              chore: repeatingOut(template, loaded.zones),
              removed: false,
              changed,
            };
      if (!choreTemplateSchema.safeParse({ ...next, updatedAt: now }).success)
        return { ok: false, error: "That change could not be saved." };
    }
    const removed = input.remove === true;
    const out = {
      kind: "repeating" as const,
      chore: repeatingOut(next, loaded.zones),
      removed,
      changed,
    };
    if (input.dryRun === true) return { ok: true, saved: false, ...out };
    const saved = await writeRecords(
      db,
      propertyId,
      deviceId,
      [write("choreTemplates", template, next, removed)],
      now,
    );
    return saved.ok ? { ok: true, saved: true, ...out } : saved;
  }

  // A one-off chore.
  const before = task!;
  if (input.repeat !== undefined || input.days !== undefined)
    return {
      ok: false,
      error: "A one-off chore can't be made repeating. Add a repeating chore and delete this one.",
    };
  if (input.weather !== undefined)
    return { ok: false, error: "Only a repeating chore can wait for the weather." };
  if (input.active !== undefined)
    return { ok: false, error: "Only a repeating chore can be paused. Delete a one-off instead." };
  let next: Task = before;
  if (input.remove !== true) {
    if (title !== undefined && title !== before.title) {
      next = { ...next, title };
      changed.push("title");
    }
    if (detail !== undefined && (detail || undefined) !== before.detail) {
      next = setOrClear(next, "detail", detail || undefined);
      changed.push("detail");
    }
    if (input.dueOn !== undefined || input.timeOfDay !== undefined) {
      const dueOn = input.dueOn ?? dayKey(wallClock(before.dueAt, loaded.timeZone));
      if (!validDay(dueOn)) return { ok: false, error: "Give the day as YYYY-MM-DD." };
      const part =
        input.timeOfDay === undefined
          ? timeOfDayOf(before.dueAt, loaded.timeZone)
          : ((input.timeOfDay ?? undefined) as TimeOfDay | undefined);
      const dueAt = oneOffDueAt(dueOn, part, loaded.timeZone);
      // To the minute: a stored time can come back without its milliseconds.
      if (
        Math.floor(dueAt.getTime() / 60_000) !==
        Math.floor(new Date(before.dueAt).getTime() / 60_000)
      ) {
        next = { ...next, dueAt };
        changed.push(input.dueOn !== undefined ? "day" : "part of the day");
      }
    }
    if (zoneId !== undefined && (zoneId ?? undefined) !== before.zoneId) {
      next = setOrClear(next, "zoneId", zoneId ?? undefined);
      changed.push("place");
    }
    if (input.assignee !== undefined) {
      let assignedTo: Ulid | undefined;
      if (input.assignee !== null && input.assignee.trim() !== "") {
        const person = pickNamed(loaded.people, input.assignee, "person");
        if (typeof person === "string") return { ok: false, error: person };
        assignedTo = person.id as Ulid;
      }
      if (assignedTo !== before.assignedTo) {
        next = setOrClear(next, "assignedTo", assignedTo);
        changed.push("assignee");
      }
    }
    if (changed.length === 0)
      return input.dryRun === true
        ? { ok: false, error: "Nothing to change." }
        : {
            ok: true,
            saved: false,
            kind: "oneOff",
            chore: oneOffOut(before, loaded),
            removed: false,
            changed,
          };
    if (!taskSchema.safeParse({ ...next, updatedAt: now }).success)
      return { ok: false, error: "That change could not be saved." };
  }
  const removed = input.remove === true;
  const out = { kind: "oneOff" as const, chore: oneOffOut(next, loaded), removed, changed };
  if (input.dryRun === true) return { ok: true, saved: false, ...out };
  const saved = await writeRecords(
    db,
    propertyId,
    deviceId,
    [write("tasks", before, next, removed)],
    now,
  );
  return saved.ok ? { ok: true, saved: true, ...out } : saved;
}
