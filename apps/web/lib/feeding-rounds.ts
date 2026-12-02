import { TIME_OF_DAY_LABELS, type ChoreEntry, type TimeOfDay } from "@galaxy-farm/core";

/**
 * Feeding, collapsed to one chore per part of the day (Eli, 2026-12-02).
 *
 * The plans add up to one trip per pen and time — right for the feed room,
 * where somebody is scooping pen by pen, and too much for a chore list, where
 * the question is only "has the morning feeding been done". So the chore
 * lists (Today, Chores, the barn's Today's Chores board, Hive's fridge board)
 * show "Morning feeding", "Evening feeding" and so on, and the pens, amounts
 * and places live one tap away: on the Feed page and the Feed Room board.
 *
 * Nothing new is stored. A round is a view over the trips: ticking it ticks
 * every trip in it that is not done yet (or un-ticks them all when it is
 * already done), under the trips' own ids — so the feed room, the ZNT cube
 * records and anything ticked one pen at a time all keep agreeing.
 */

export const FEEDING_ROUND_PREFIX = "feeding-round:";

export interface FeedingRound {
  /** The summary row the lists show. */
  readonly entry: ChoreEntry;
  readonly timeOfDay: TimeOfDay;
  /** The trips behind it, in due order. */
  readonly stops: readonly ChoreEntry[];
}

/** The `feeding:…` key of a trip, ticked or not; undefined for anything else. */
export function feedingKeyOf(entry: Pick<ChoreEntry, "id" | "sourceKey">): string | undefined {
  const key = entry.sourceKey ?? entry.id;
  return key.startsWith("feeding:") ? key : undefined;
}

/** `feeding:<kind>:<ref>:<time>:<day>` — read from the end, a place in words may hold colons. */
function partsOf(key: string): { timeOfDay: TimeOfDay; day: string } | undefined {
  const parts = key.split(":");
  const time = parts[parts.length - 2];
  const day = parts[parts.length - 1];
  if (time === undefined || day === undefined || !(time in TIME_OF_DAY_LABELS)) return undefined;
  return { timeOfDay: time as TimeOfDay, day };
}

export function feedingRoundId(timeOfDay: TimeOfDay, day: string): string {
  return `${FEEDING_ROUND_PREFIX}${timeOfDay}:${day}`;
}

export function isFeedingRoundId(id: string): boolean {
  return id.startsWith(FEEDING_ROUND_PREFIX);
}

/** "Morning feeding", "Evening feeding". */
export function feedingRoundTitle(timeOfDay: TimeOfDay): string {
  return `${TIME_OF_DAY_LABELS[timeOfDay]} feeding`;
}

/**
 * Who a trip feeds, short: "Morning feed · Show heifers" → "Show heifers".
 *
 * The kernel titles every trip "<Part of day> feed · <plan names>", so the
 * part after the dot is the name somebody looks for.
 */
export function stopName(entry: Pick<ChoreEntry, "title">): string {
  const at = entry.title.indexOf(" · ");
  return at === -1 ? entry.title : entry.title.slice(at + 3);
}

function roundDetail(stops: readonly ChoreEntry[]): string {
  const left = stops.filter((stop) => stop.completedAt === undefined);
  if (left.length === 0 || left.length === stops.length) {
    return stops.map(stopName).join(", ");
  }
  return `${stops.length - left.length} of ${stops.length} fed · ${left.map(stopName).join(", ")} left`;
}

function summaryOf(timeOfDay: TimeOfDay, day: string, stops: readonly ChoreEntry[]): ChoreEntry {
  const done = stops.every((stop) => stop.completedAt !== undefined);
  // The last tick finishes the round, so it is the one the row credits.
  const last = done
    ? [...stops].sort(
        (left, right) =>
          (left.completedAt as Date).getTime() - (right.completedAt as Date).getTime(),
      )[stops.length - 1]
    : undefined;
  const dueAt = stops.reduce(
    (soonest, stop) => (stop.dueAt < soonest ? stop.dueAt : soonest),
    stops[0]!.dueAt,
  );

  return {
    id: feedingRoundId(timeOfDay, day),
    title: feedingRoundTitle(timeOfDay),
    detail: roundDetail(stops),
    dueAt,
    ...(last === undefined ? {} : { completedAt: last.completedAt, completedBy: last.completedBy }),
    carriedOver: false,
    overdue: stops.some((stop) => stop.completedAt === undefined && stop.overdue),
  };
}

/**
 * The list with every part of the day's trips folded into one round.
 *
 * The round takes the place of its first trip, so the list keeps its order.
 * A trip owed from an earlier day is left as it is: it is a different day's
 * round, and folding it into today's would hide that it is late.
 */
export function collapseFeedingRounds(entries: readonly ChoreEntry[]): {
  readonly entries: readonly ChoreEntry[];
  readonly rounds: ReadonlyMap<string, FeedingRound>;
} {
  const groups = new Map<string, { timeOfDay: TimeOfDay; day: string; stops: ChoreEntry[] }>();
  const roundOf = new Map<ChoreEntry, string>();

  for (const entry of entries) {
    if (entry.carriedOver) continue;
    const key = feedingKeyOf(entry);
    if (key === undefined) continue;
    const parts = partsOf(key);
    if (parts === undefined) continue;

    const id = feedingRoundId(parts.timeOfDay, parts.day);
    const group = groups.get(id) ?? { ...parts, stops: [] };
    group.stops.push(entry);
    groups.set(id, group);
    roundOf.set(entry, id);
  }

  const rounds = new Map<string, FeedingRound>();
  for (const [id, group] of groups) {
    rounds.set(id, {
      entry: summaryOf(group.timeOfDay, group.day, group.stops),
      timeOfDay: group.timeOfDay,
      stops: group.stops,
    });
  }

  const placed = new Set<string>();
  const collapsed: ChoreEntry[] = [];
  for (const entry of entries) {
    const id = roundOf.get(entry);
    if (id === undefined) {
      collapsed.push(entry);
      continue;
    }
    if (placed.has(id)) continue;
    placed.add(id);
    collapsed.push((rounds.get(id) as FeedingRound).entry);
  }

  return { entries: collapsed, rounds };
}

/**
 * The trips one tap on a round changes.
 *
 * Not done yet: every trip still open, so a pen somebody already ticked in
 * the feed room keeps its own time and name. Done: every trip, back to open.
 */
export function roundTargets(round: FeedingRound): {
  readonly done: boolean;
  readonly stops: readonly ChoreEntry[];
} {
  const done = round.entry.completedAt === undefined;
  return {
    done,
    stops: round.stops.filter((stop) => (stop.completedAt === undefined) === done),
  };
}
