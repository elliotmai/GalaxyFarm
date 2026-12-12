import {
  dayKey,
  descendantsOf,
  isOnProperty,
  type ChoreEntry,
  type PastureCareLog,
  type Task,
  type Ulid,
  type Zone,
  type ZoneAssignment,
} from "@galaxy-farm/core";

import { drawnPlace, placeOf, type JobsByPlace, type PlaceContext } from "@/lib/today-jobs";

/** A place's own page. The address carries the id and nothing else. */
export const placeHref = (id: Ulid) => `/admin/farm/${id}`;

/**
 * The Places tab and one place's page (look stage K4).
 *
 * Everything here is worked out from what the device already holds: who is
 * standing where, which of today's jobs happen where, and what was done at a
 * place lately. Pure, so the counts on the plan are tested without a screen.
 */

/** Somebody standing somewhere: an animal, or a flock with its birds. */
export interface Resident {
  readonly id: string;
  /** "cattle", "horses", "chickens", or one of the pets. */
  readonly group: string;
  /** An animal of its own. A flock is one row for all its birds. */
  readonly selectable: boolean;
  /** A flock's bird count. */
  readonly badge: string | undefined;
  readonly onFarm: boolean;
  readonly outside: { readonly id: Ulid } | undefined;
  readonly inside: { readonly id: Ulid } | undefined;
}

/**
 * Who is at each place now. Each is in one place: her pen or pasture, else the
 * barn or stall she is in (the pick the Animals page makes), so the counts add
 * up to the head on the farm.
 */
export function residentsByPlace<R extends Resident>(residents: readonly R[]): Map<Ulid, R[]> {
  const byPlace = new Map<Ulid, R[]>();
  for (const resident of residents) {
    const place = resident.outside ?? resident.inside;
    if (!resident.onFarm || place === undefined) continue;
    byPlace.set(place.id, [...(byPlace.get(place.id) ?? []), resident]);
  }
  return byPlace;
}

/** Stock by the head, poultry by the bird. Pets are neither. */
export interface Head {
  readonly head: number;
  readonly birds: number;
}

export const NOBODY: Head = { head: 0, birds: 0 };

export function headOf(residents: readonly Resident[]): Head {
  let head = 0;
  let birds = 0;
  for (const resident of residents) {
    if (resident.group === "chickens") {
      birds += resident.selectable ? 1 : Number(resident.badge) || 0;
    } else if (resident.group === "cattle" || resident.group === "horses") {
      head += 1;
    }
  }
  return { head, birds };
}

export function addHead(left: Head, right: Head): Head {
  return { head: left.head + right.head, birds: left.birds + right.birds };
}

/** "6 head", "18 birds", "2 head, 18 birds". Nothing for nobody. */
export function headLine({ head, birds }: Head): string {
  return [
    head === 0 ? undefined : `${head} head`,
    birds === 0 ? undefined : `${birds} ${birds === 1 ? "bird" : "birds"}`,
  ]
    .filter((part) => part !== undefined)
    .join(", ");
}

/** A place and every place inside it: a barn with its stalls, an area with its pens. */
export function withInside(zones: readonly Zone[], id: Ulid): Set<Ulid> {
  return new Set([id, ...descendantsOf(zones, id).map((zone) => zone.id)]);
}

/** One line of the places list. */
export interface PlaceRow {
  readonly zone: Zone;
  /** 1 for a stall or pen listed under its barn. */
  readonly depth: 0 | 1;
}

export interface PlaceSection {
  readonly key: string;
  /** The area these are in, "Away" for places off the property, nothing for places in no area. */
  readonly title: string | undefined;
  /** The area itself, when the section is one. */
  readonly zone: Zone | undefined;
  readonly rows: readonly PlaceRow[];
}

const byName = (left: Zone, right: Zone) =>
  left.name.localeCompare(right.name, undefined, { numeric: true });

/**
 * The places as a list: the ones in no area first, then each area with its
 * pens, then places off the property. A barn's stalls follow it, set in. A
 * place that is no longer in use is left out.
 */
export function placeSections(zones: readonly Zone[]): PlaceSection[] {
  const live = zones.filter((zone) => zone.active);
  const ids = new Set(live.map((zone) => zone.id));
  const childrenOf = (id: Ulid) => live.filter((zone) => zone.parentZoneId === id).sort(byName);
  // A place whose barn or area is gone stands on its own.
  const roots = live
    .filter((zone) => zone.parentZoneId === undefined || !ids.has(zone.parentZoneId))
    .sort(byName);
  const rowsFor = (held: readonly Zone[]): PlaceRow[] =>
    held.flatMap((zone) => [
      { zone, depth: 0 as const },
      ...childrenOf(zone.id).map((child) => ({ zone: child, depth: 1 as const })),
    ]);

  const areas = roots.filter((zone) => zone.type === "area");
  const away = roots.filter((zone) => !isOnProperty(zone));
  const alone = roots.filter((zone) => zone.type !== "area" && isOnProperty(zone));

  return [
    { key: "alone", title: undefined, zone: undefined, rows: rowsFor(alone) },
    ...areas.map((area) => ({
      key: area.id as string,
      title: area.name,
      zone: area,
      rows: rowsFor(childrenOf(area.id)),
    })),
    { key: "away", title: "Away", zone: undefined, rows: rowsFor(away) },
    // An area with nothing in it yet still shows: somebody made it.
  ].filter((section) => section.rows.length > 0 || section.zone !== undefined);
}

/** The one number a place carries on the plan: its head, or its birds when it holds no stock. */
export function planNumber(held: Head | undefined): number {
  if (held === undefined) return 0;
  return held.head > 0 ? held.head : held.birds;
}

/**
 * The number to write on each outlined place of the plan. A place with no
 * outline of its own (a stall) is counted on the nearest outlined place that
 * holds it (its barn), so everybody on the plan is counted once.
 */
export function planCounts(
  residents: ReadonlyMap<Ulid, readonly Resident[]>,
  zones: readonly Zone[],
): Map<Ulid, Head> {
  const counts = new Map<Ulid, Head>();
  for (const [id, held] of residents) {
    const drawn = drawnPlace(id, zones);
    if (drawn !== undefined) counts.set(drawn, addHead(counts.get(drawn) ?? NOBODY, headOf(held)));
  }
  return counts;
}

/** Today's jobs at one place, and at the places inside it. */
export interface JobsHere {
  /** Left from an earlier day. */
  readonly leftover: readonly ChoreEntry[];
  readonly open: readonly ChoreEntry[];
  readonly done: readonly ChoreEntry[];
  /** Jobs still to do that are late: the leftover ones and today's overdue ones. */
  readonly late: number;
}

export function jobsHere(
  jobs: JobsByPlace,
  ids: ReadonlySet<Ulid>,
  context: PlaceContext,
): JobsHere {
  const here = jobs.places.filter((place) => ids.has(place.key as Ulid));
  const leftover = jobs.leftover.filter((entry) => {
    const place = placeOf(entry, context);
    return place !== undefined && ids.has(place);
  });
  const open = here.flatMap((place) => place.open);
  return {
    leftover,
    open,
    done: here.flatMap((place) => place.done),
    late: leftover.length + open.filter((entry) => entry.overdue).length,
  };
}

/** When everybody here now came in, if they all came on one day. */
export function hereSince(
  ids: ReadonlySet<Ulid>,
  residentIds: readonly string[],
  assignments: readonly ZoneAssignment[],
): Date | undefined {
  const who = new Set(residentIds);
  const arrivals = assignments.filter(
    (assignment) =>
      assignment.periodTo === undefined &&
      assignment.deletedAt === undefined &&
      ids.has(assignment.zoneId) &&
      who.has(assignment.animalId),
  );
  const first = arrivals[0];
  if (first === undefined) return undefined;
  // A flock is kept by its coop, not moved in, so no one day covers a place it shares.
  if (new Set(arrivals.map((assignment) => assignment.animalId)).size < who.size) return undefined;
  const day = dayKey(first.periodFrom);
  return arrivals.every((assignment) => dayKey(assignment.periodFrom) === day)
    ? first.periodFrom
    : undefined;
}

/** When the last animal left a place that now stands empty. */
export function emptySince(
  ids: ReadonlySet<Ulid>,
  assignments: readonly ZoneAssignment[],
): Date | undefined {
  const here = assignments.filter(
    (assignment) => assignment.deletedAt === undefined && ids.has(assignment.zoneId),
  );
  if (here.some((assignment) => assignment.periodTo === undefined)) return undefined;
  return here
    .map((assignment) => assignment.periodTo)
    .filter((left): left is Date => left !== undefined)
    .sort((left, right) => right.getTime() - left.getTime())[0];
}

/** One thing that happened at a place. */
export interface HistoryLine {
  readonly key: string;
  readonly at: Date;
  readonly text: string;
}

const CARE_WORDS: Readonly<Record<PastureCareLog["action"], string>> = {
  seed: "Seeded",
  overseed: "Overseeded",
  fertilize: "Fertilized",
  spray: "Sprayed",
  mow: "Mowed",
  drag: "Dragged",
  soil_test: "Soil tested",
};

/** "Maple", "Maple and Hazel", "Maple, Hazel and Fern", then a count. */
function who(names: readonly string[]): string {
  if (names.length > 3) return `${names.length} animals`;
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export interface HistoryInput {
  /** The place and the places inside it. */
  readonly ids: ReadonlySet<Ulid>;
  readonly assignments: readonly ZoneAssignment[];
  /** What an animal is called. An animal this cannot name is left out. */
  readonly nameOf: (animalId: Ulid) => string | undefined;
  readonly care: readonly PastureCareLog[];
  readonly tasks: readonly Task[];
  readonly eggs: readonly {
    readonly id: string;
    readonly zoneId?: Ulid | undefined;
    readonly flockId?: Ulid | undefined;
    readonly collectedOn: Date;
    readonly total: number;
    readonly deletedAt?: Date | undefined;
  }[];
  /** The coop each flock lives in, for an egg count written against the flock. */
  readonly flockPlace: ReadonlyMap<Ulid, Ulid>;
  readonly limit?: number;
}

/**
 * What has happened at a place lately, newest first: who moved in and out,
 * what was put on the ground, the jobs done here and the last egg count.
 *
 * A job that comes round every day would fill the list with itself, so each
 * job shows once, the last time it was done. An animal moved between two
 * stalls of one barn has not moved as far as the barn is concerned.
 */
export function placeHistory(input: HistoryInput): HistoryLine[] {
  const { ids } = input;
  const lines: HistoryLine[] = [];

  const moves = new Map<string, { at: Date; inward: boolean; animals: Ulid[] }>();
  const note = (at: Date, inward: boolean, animalId: Ulid) => {
    const key = `${dayKey(at)}:${inward ? "in" : "out"}`;
    const move = moves.get(key) ?? { at, inward, animals: [] };
    if (!move.animals.includes(animalId)) move.animals.push(animalId);
    if (at > move.at) move.at = at;
    moves.set(key, move);
  };
  const here = input.assignments.filter(
    (assignment) => assignment.deletedAt === undefined && ids.has(assignment.zoneId),
  );
  for (const assignment of here) {
    note(assignment.periodFrom, true, assignment.animalId);
    if (assignment.periodTo !== undefined) note(assignment.periodTo, false, assignment.animalId);
  }
  for (const [key, move] of moves) {
    const day = key.slice(0, key.indexOf(":"));
    const other = moves.get(`${day}:${move.inward ? "out" : "in"}`);
    const names = move.animals
      // In and out on one day is a move inside the place, or a slip put right.
      .filter((id) => other === undefined || !other.animals.includes(id))
      .map((id) => input.nameOf(id))
      .filter((name): name is string => name !== undefined);
    if (names.length === 0) continue;
    lines.push({
      key: `move:${key}`,
      at: move.at,
      text: `${who(names)} moved ${move.inward ? "in" : "out"}`,
    });
  }

  for (const log of input.care) {
    if (log.deletedAt !== undefined || !ids.has(log.zoneId)) continue;
    const product = log.product?.trim();
    lines.push({
      key: `care:${log.id}`,
      at: log.performedOn,
      text:
        product === undefined || product === "" || log.action === "soil_test"
          ? CARE_WORDS[log.action]
          : `${CARE_WORDS[log.action]}: ${product}`,
    });
  }

  const lastDone = new Map<string, Task>();
  for (const task of input.tasks) {
    if (task.deletedAt !== undefined || task.completedAt === undefined) continue;
    if (task.zoneId === undefined || !ids.has(task.zoneId)) continue;
    const held = lastDone.get(task.title);
    if (held?.completedAt === undefined || task.completedAt > held.completedAt) {
      lastDone.set(task.title, task);
    }
  }
  for (const task of lastDone.values()) {
    lines.push({
      key: `task:${task.id}`,
      at: task.completedAt as Date,
      text: `Done: ${task.title}`,
    });
  }

  const lastEggs = input.eggs
    .filter((log) => {
      const place =
        log.zoneId ?? (log.flockId === undefined ? undefined : input.flockPlace.get(log.flockId));
      return log.deletedAt === undefined && place !== undefined && ids.has(place) && log.total > 0;
    })
    .sort((left, right) => right.collectedOn.getTime() - left.collectedOn.getTime())[0];
  if (lastEggs !== undefined) {
    lines.push({
      key: `eggs:${lastEggs.id}`,
      at: lastEggs.collectedOn,
      text: `${lastEggs.total} ${lastEggs.total === 1 ? "egg" : "eggs"} collected`,
    });
  }

  return lines
    .sort((left, right) => right.at.getTime() - left.at.getTime())
    .slice(0, input.limit ?? 8);
}
