import {
  FEEDING_TIME_ORDER,
  TIME_OF_DAY_LABELS,
  feedingChoreId,
  feedingTripsForDay,
  isOnFarm,
  isTotal,
  type Animal,
  type FeedingPlan,
  type Task,
  type TimeOfDay,
  type Unit,
  type Zone,
} from "@galaxy-farm/core";
import type { FeedType } from "@galaxy-farm/module-feed";

import { amountWords, receptacleWords } from "@/lib/feed-lines";

/**
 * The feed room board (spec §4.4, §5.3; Eli, 2026-12-01).
 *
 * What somebody standing at the feed bins needs: for each part of the day,
 * how much of each feed to scoop altogether, then pen by pen what goes where
 * and in what, with a tick for each pen once it is fed.
 *
 * Derived from the feeding plans, the same trips Today's Chores ticks, under
 * the same ids — so ticking a pen here ticks it on the chores board, on the
 * phone and on the sitter's screen, and nothing is written twice.
 */

export interface FeedRoomLine {
  /** "8 lb Show mix" — the scoop, as the plan was written. */
  readonly scoop: string;
  /** "each, 4 head: 32 lb in all", "between 4", or empty for one animal. */
  readonly forWhom: string;
  /** ", in the bunk" — empty when the plan does not say. */
  readonly into: string;
  readonly notes?: string | undefined;
}

export interface FeedRoomGroup {
  /** The plan's own name: "Show heifers", "Cows and pairs". */
  readonly name: string;
  readonly head: number;
  /** What `head` counts: "head" for stock, "cats" or "dogs" for a plan that feeds only those. */
  readonly noun: string;
  readonly lines: readonly FeedRoomLine[];
  readonly specialNotes?: string | undefined;
}

export interface FeedRoomStop {
  /** The trip's chore id, which is also the stored task's `sourceKey`. */
  readonly id: string;
  /** Where: the pen's name, or the place in words. */
  readonly where: string;
  readonly groups: readonly FeedRoomGroup[];
  /** The stored row once somebody has ticked it. */
  readonly task?: Task | undefined;
  readonly done: boolean;
}

export interface FeedRoomTotal {
  readonly feed: string;
  /** "32 lb", "3 scoops". */
  readonly amount: string;
}

export interface FeedRoomTime {
  readonly timeOfDay: TimeOfDay;
  readonly label: string;
  /** Everything to scoop for this part of the day, feed by feed. */
  readonly totals: readonly FeedRoomTotal[];
  readonly stops: readonly FeedRoomStop[];
}

/** Cats are not counted as head (audit E9): a plan for pets names them, and a mix is "animals". */
function countNoun(species: readonly (string | undefined)[]): string {
  const kinds = new Set(species);
  if (kinds.size === 1 && kinds.has("cat")) return "cats";
  if (kinds.size === 1 && kinds.has("dog")) return "dogs";
  return [...kinds].some((kind) => kind === "cat" || kind === "dog" || kind === "reptile")
    ? "animals"
    : "head";
}

/** One decimal at most: "12.5 lb", never "12.499999 lb". */
function tidy(value: number): number {
  return Math.round(value * 10) / 10;
}

export function feedRoomDay({
  plans,
  zones,
  feeds,
  animals,
  tasks,
  date,
}: {
  readonly plans: readonly FeedingPlan[];
  readonly zones: readonly Zone[];
  readonly feeds: readonly FeedType[];
  readonly animals: readonly (Pick<Animal, "id" | "status"> & Partial<Pick<Animal, "species">>)[];
  readonly tasks: readonly Task[];
  readonly date: Date;
}): FeedRoomTime[] {
  const zoneName = new Map(zones.map((zone) => [zone.id, zone.name]));
  const feedName = new Map(feeds.map((feed) => [feed.id, feed.name]));
  const here = new Set(animals.filter(isOnFarm).map((animal) => animal.id));
  const speciesOf = new Map(animals.map((animal) => [animal.id, animal.species]));
  const taskByKey = new Map(
    tasks.flatMap((task) =>
      task.sourceKey === undefined || task.deletedAt !== undefined
        ? []
        : [[task.sourceKey, task] as const],
    ),
  );

  interface Building {
    stops: FeedRoomStop[];
    totals: Map<string, { feed: string; unit: Unit; amount: number }>;
  }
  const times = new Map<TimeOfDay, Building>();

  for (const trip of feedingTripsForDay(plans, date)) {
    const id = feedingChoreId(trip, date);
    const where =
      trip.place.kind === "zone"
        ? (zoneName.get(trip.place.zoneId) ?? "A pen")
        : trip.place.kind === "place"
          ? trip.place.label
          : (trip.lines[0]?.plan.name ?? "Feeding");

    const time: Building = times.get(trip.timeOfDay) ?? { stops: [], totals: new Map() };
    times.set(trip.timeOfDay, time);

    const groups = new Map<string, FeedRoomGroup & { lines: FeedRoomLine[] }>();
    for (const { plan, line } of trip.lines) {
      // Counted from who is on the place today, so a sold steer stops being
      // scooped for the day he leaves. A flock is one stop, however many birds.
      const fed = plan.animalIds.filter((animalId) => here.has(animalId));
      const named = fed.length;
      const head = plan.flockIds.length > 0 ? 0 : named;
      const noun = countNoun(fed.map((animalId) => speciesOf.get(animalId)));
      const feed = feedName.get(line.feedTypeId) ?? "Feed";
      const { amount, unit } = line.amount;
      const each = !isTotal(plan) && head > 1;
      const inAll = each ? amount * head : amount;

      const forWhom =
        plan.flockIds.length > 0
          ? "for the flock"
          : each
            ? `each, ${head} ${noun}: ${amountWords(tidy(inAll), unit)} in all`
            : isTotal(plan) && head > 1
              ? `between ${head}`
              : "";

      const group = groups.get(plan.id) ?? {
        name: plan.name,
        head,
        noun,
        lines: [],
        ...(plan.specialNotes === undefined ? {} : { specialNotes: plan.specialNotes }),
      };
      groups.set(plan.id, group);
      group.lines.push({
        scoop: `${amountWords(amount, unit)} ${feed}`,
        forWhom,
        into: receptacleWords(line.receptacle).replace(/^, /, ""),
        ...(line.notes === undefined ? {} : { notes: line.notes }),
      });

      // Totals add only like to like: 3 scoops and 40 lb of the same feed
      // stay two figures rather than one wrong one.
      const key = `${line.feedTypeId}:${unit}`;
      const total = time.totals.get(key) ?? { feed, unit, amount: 0 };
      time.totals.set(key, { ...total, amount: total.amount + inAll });
    }

    const task = taskByKey.get(id);
    time.stops.push({
      id,
      where,
      groups: [...groups.values()],
      ...(task === undefined ? {} : { task }),
      done: task?.completedAt !== undefined,
    });
  }

  return [...times.entries()]
    .sort(([left], [right]) => FEEDING_TIME_ORDER[left] - FEEDING_TIME_ORDER[right])
    .map(([timeOfDay, time]) => ({
      timeOfDay,
      label: TIME_OF_DAY_LABELS[timeOfDay],
      totals: [...time.totals.values()]
        .map((total) => ({ feed: total.feed, amount: amountWords(tidy(total.amount), total.unit) }))
        .sort((left, right) => left.feed.localeCompare(right.feed)),
      stops: time.stops,
    }));
}
