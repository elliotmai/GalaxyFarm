import {
  addCalendarDays,
  ancestorsOf,
  dayKey,
  isOnProperty,
  openAssignments,
  startOfDay,
  type Animal,
  type CalendarEntry,
  type ChoreEntry,
  type Ulid,
  type Zone,
  type ZoneAssignment,
} from "@galaxy-farm/core";

import type { FeedingRound } from "@/lib/feeding-rounds";

/**
 * Today's jobs, under the place they happen (look stage K2).
 *
 * The day sheet is one list in due order. A person walking the farm does it by
 * place: everything at the coop, then everything in the barn. So the sheet is
 * cut by place here, with what was left from an earlier day pulled out to lead
 * the page. Pure, so the cut is tested without a screen.
 */

export interface PlaceJobs {
  /** The zone's id, or `ELSEWHERE` for jobs with no one place. */
  readonly key: string;
  readonly zone: Zone | undefined;
  readonly name: string;
  readonly open: readonly ChoreEntry[];
  readonly done: readonly ChoreEntry[];
  /** Open jobs here that are past due. */
  readonly late: number;
}

export interface JobsByPlace {
  /** Written down on an earlier day and still not done. Leads the page. */
  readonly leftover: readonly ChoreEntry[];
  /** Places with work left first, each in the sheet's own order. */
  readonly places: readonly PlaceJobs[];
}

export const ELSEWHERE = "elsewhere";

/** What the group of jobs with no one place is called. */
export const ELSEWHERE_NAME = "Around the farm";

export interface PlaceContext {
  readonly zones: readonly Zone[];
  readonly animals: readonly Animal[];
  readonly assignments: readonly ZoneAssignment[];
  /** The trips behind each folded feeding round, by the round's id. */
  readonly rounds: ReadonlyMap<string, FeedingRound>;
}

/** The one zone every id shares: itself when they agree, else the nearest zone that holds them all. */
function sharedZone(ids: readonly (Ulid | undefined)[], zones: readonly Zone[]): Ulid | undefined {
  const [first, ...rest] = ids;
  if (first === undefined || rest.some((id) => id === undefined)) return undefined;
  const chain = (id: Ulid) => [id, ...ancestorsOf(zones, id).map((zone) => zone.id)];
  const others = (rest as Ulid[]).map((id) => new Set(chain(id)));
  return chain(first).find((id) => others.every((held) => held.has(id)));
}

/**
 * Where a job happens: its own zone, else where its animal is standing now
 * (her pasture before her stall, the same pick the map makes). A feeding round
 * is where all its pens are: the one pen, or the barn or area that holds them.
 * No answer means it has no one place.
 */
export function placeOf(entry: ChoreEntry, context: PlaceContext): Ulid | undefined {
  const round = context.rounds.get(entry.id);
  if (round !== undefined) {
    return sharedZone(
      round.stops.map((stop) => placeOf(stop, { ...context, rounds: new Map() })),
      context.zones,
    );
  }
  const zoneById = new Map(context.zones.map((zone) => [zone.id, zone]));
  // A zone that has since been deleted is no place; the animal still is.
  if (entry.zoneId !== undefined && zoneById.has(entry.zoneId)) return entry.zoneId;
  if (entry.animalId === undefined) return undefined;
  const open = openAssignments(context.assignments, entry.animalId).filter((assignment) =>
    zoneById.has(assignment.zoneId),
  );
  const outside = open.find((assignment) => zoneById.get(assignment.zoneId)?.indoor === false);
  return (outside ?? open[0])?.zoneId;
}

export function jobsByPlace(sheet: readonly ChoreEntry[], context: PlaceContext): JobsByPlace {
  const zoneById = new Map(context.zones.map((zone) => [zone.id, zone]));
  const isLeftover = (entry: ChoreEntry) => entry.carriedOver && entry.completedAt === undefined;

  const groups = new Map<
    string,
    { zone: Zone | undefined; open: ChoreEntry[]; done: ChoreEntry[] }
  >();
  for (const entry of sheet) {
    if (isLeftover(entry)) continue;
    const zone = zoneById.get(placeOf(entry, context) as Ulid);
    const key = zone?.id ?? ELSEWHERE;
    const group = groups.get(key) ?? { zone, open: [], done: [] };
    (entry.completedAt === undefined ? group.open : group.done).push(entry);
    groups.set(key, group);
  }

  const places = [...groups.entries()].map(([key, group]): PlaceJobs => ({
    key,
    zone: group.zone,
    name: group.zone?.name ?? ELSEWHERE_NAME,
    open: group.open,
    done: group.done,
    late: group.open.filter((entry) => entry.overdue).length,
  }));

  return {
    leftover: sheet.filter(isLeftover),
    // A stable sort: places with work left keep the sheet's order, finished ones follow.
    places: places.sort((a, b) => Number(b.open.length > 0) - Number(a.open.length > 0)),
  };
}

/** "Left from yesterday" when that is true of all of it; "Left over" when some of it is older. */
export function leftoverTitle(entries: readonly ChoreEntry[], now: Date): string {
  const yesterday = addCalendarDays(startOfDay(now), -1);
  return entries.every((entry) => entry.dueAt >= yesterday) ? "Left from yesterday" : "Left over";
}

/** Whether the small plan draws this zone: on the place, in use, and outlined. */
export function isDrawn(zone: Zone): boolean {
  return isOnProperty(zone) && zone.active && zone.boundary !== undefined;
}

/** Where a place shows on the plan: itself when it is outlined, else the nearest outlined place that holds it. */
export function drawnPlace(id: Ulid | undefined, zones: readonly Zone[]): Ulid | undefined {
  if (id === undefined) return undefined;
  const chain = [zones.find((zone) => zone.id === id), ...ancestorsOf(zones, id)];
  return chain.find((zone) => zone !== undefined && isDrawn(zone))?.id;
}

/**
 * The places to mark on the small plan, with how many jobs are late at each.
 *
 * A place with no outline of its own (a stall) is marked on the nearest zone
 * above it that the plan draws (its barn), so the mark still lands on the
 * plan. A job at a place the plan cannot show is not marked at all.
 */
export function latePlaces(jobs: JobsByPlace, context: PlaceContext): Map<Ulid, number> {
  const drawn = (id: Ulid | undefined) => drawnPlace(id, context.zones);

  const late = [
    ...jobs.leftover,
    ...jobs.places.flatMap((place) => place.open.filter((entry) => entry.overdue)),
  ];
  const marks = new Map<Ulid, number>();
  for (const entry of late) {
    const id = drawn(placeOf(entry, context));
    if (id !== undefined) marks.set(id, (marks.get(id) ?? 0) + 1);
  }
  return marks;
}

export interface WeekDay {
  readonly date: Date;
  /** `YYYY-MM-DD` on this device's clock. */
  readonly key: string;
  readonly entries: readonly CalendarEntry[];
}

/**
 * The next days, each with what is on it (today first).
 *
 * A thing is listed on the day it starts, so a calving window is one row and
 * not seven. A chore that comes round on every coming day is left out: it is
 * on today's list, and six copies of "Collect eggs" would bury the farrier.
 * Today itself is counted out of that test, because a chore ticked today has
 * become a stored task and no longer reads as its template.
 *
 * Today keeps only what somebody put on the calendar by hand, and a batch of
 * meat birds' day. Its chores are the job list, and what is due today (a tank
 * to read, a shot, a group's step) is already a row in "Needs you". A batch's
 * day is on no due list, so without this it would show on the six days
 * before it and not on the day itself.
 */
const ON_TODAY: ReadonlySet<CalendarEntry["kind"]> = new Set(["manual", "batch_day"]);

export function weekAhead(entries: readonly CalendarEntry[], from: Date, days = 7): WeekDay[] {
  const keys = Array.from({ length: days }, (_, index) => dayKey(addCalendarDays(from, index)));
  const coming = keys.slice(1);

  const seenOn = new Map<string, Set<string>>();
  for (const entry of entries) {
    if (entry.source?.entity !== "choreTemplates") continue;
    const on = seenOn.get(entry.source.id) ?? new Set<string>();
    on.add(dayKey(entry.at));
    seenOn.set(entry.source.id, on);
  }
  const everyDay = (entry: CalendarEntry) =>
    entry.source?.entity === "choreTemplates" &&
    coming.length > 0 &&
    coming.every((key) => seenOn.get(entry.source!.id)?.has(key) === true);

  return keys.map((key, index) => ({
    date: addCalendarDays(from, index),
    key,
    entries: entries.filter(
      (entry) =>
        dayKey(entry.at) === key && (index === 0 ? ON_TODAY.has(entry.kind) : !everyDay(entry)),
    ),
  }));
}
