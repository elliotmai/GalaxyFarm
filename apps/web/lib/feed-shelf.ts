import { headCountOf, isOnFarm, type Animal, type FeedingPlan, type Ulid } from "@galaxy-farm/core";
import {
  feedProjectionWithPastUse,
  herdDemand,
  isProjectionLow,
  lastCount,
  type FeedConsumption,
  type FeedPurchase,
  type FeedType,
} from "@galaxy-farm/module-feed";
import { headCountOn, type Flock, type FlockAdjustment } from "@galaxy-farm/module-poultry";

import { amountWords } from "@/lib/feed-lines";

/**
 * What is on the feed shelf, one line a feed (design requirements 2026-12-10,
 * build step 1b).
 *
 * The same arithmetic the Feed screen's shed uses (`feedProjectionWithPastUse`
 * over `herdDemand`), with every input passed in, so the old hand's page reads
 * it on the server and the barn's feed room reads it off the device and the
 * two cannot disagree with the shed.
 */

export interface FeedShelfLine {
  readonly feedTypeId: Ulid;
  readonly name: string;
  readonly unit: FeedType["unit"];
  /** Never shown below zero; `overUsed` says the books went under. */
  readonly onHand: number;
  /** More was logged used than was ever bought or counted: the fix is a count. */
  readonly overUsed: boolean;
  /** Whole days until it runs out, when something is eating it. */
  readonly daysLeft?: number | undefined;
  readonly low: boolean;
  /** When somebody last stood in the shed and counted it. */
  readonly countedOn?: Date | undefined;
}

export interface FeedShelfInput {
  readonly feeds: readonly FeedType[];
  readonly purchases: readonly FeedPurchase[];
  readonly consumption: readonly FeedConsumption[];
  readonly plans: readonly FeedingPlan[];
  readonly animals: readonly Pick<Animal, "id" | "status" | "colonyCount">[];
  readonly flocks: readonly Flock[];
  readonly flockAdjustments: readonly FlockAdjustment[];
  readonly now: Date;
}

/** Low first and soonest out first, then by name: what to order leads the list. */
export function feedShelf(input: FeedShelfInput): FeedShelfLine[] {
  const live = <T extends { readonly deletedAt?: Date | undefined }>(rows: readonly T[]) =>
    rows.filter((row) => row.deletedAt === undefined);
  const purchases = live(input.purchases);
  const consumption = live(input.consumption);
  const activePlans = live(input.plans).filter((plan) => plan.active);
  const demand = herdDemand({
    plans: activePlans,
    feeds: input.feeds,
    // Only the animals on the place are eating.
    animals: input.animals
      .filter((animal) => isOnFarm(animal))
      .map((animal) => ({ id: animal.id, heads: headCountOf(animal) })),
    flocks: live(input.flocks)
      .filter((flock) => flock.active)
      .map((flock) => ({
        id: flock.id,
        heads: headCountOn(flock, live(input.flockAdjustments), input.now),
      })),
  });

  return live(input.feeds)
    .filter((feed) => feed.active)
    .map((feed): FeedShelfLine => {
      const { projection } = feedProjectionWithPastUse(
        feed,
        purchases,
        consumption,
        demand.perDay,
        activePlans,
        input.now,
      );
      const daysLeft =
        projection.runsOutOn === undefined
          ? undefined
          : Math.max(
              0,
              Math.round((projection.runsOutOn.getTime() - input.now.getTime()) / 86_400_000),
            );
      return {
        feedTypeId: feed.id,
        name: feed.name,
        unit: feed.unit,
        onHand: Math.max(0, projection.onHand),
        overUsed: projection.onHand < 0,
        daysLeft,
        low: isProjectionLow(projection, input.now),
        countedOn: lastCount(feed.id, consumption)?.usedOn,
      };
    })
    .sort(
      (left, right) =>
        // An empty shelf leads even when nothing is eating it, which is not "low".
        Number(right.low || right.onHand <= 0) - Number(left.low || left.onHand <= 0) ||
        (left.daysLeft ?? Number.POSITIVE_INFINITY) -
          (right.daysLeft ?? Number.POSITIVE_INFINITY) ||
        left.name.localeCompare(right.name),
    );
}

/** "12 round bales", "1 bag", "40 lb": the count as it is said in the shed. */
export function shelfAmount(line: Pick<FeedShelfLine, "onHand" | "unit">): string {
  // A scrap is still something: it must not round to the "0" an empty shelf says.
  const amount = line.onHand > 0 ? Math.max(0.1, Math.round(line.onHand * 10) / 10) : 0;
  // On a shelf nothing and a part are plural, "0 bags" and "0.5 bags", where a
  // serving is "0.5 bag".
  return amount === 1
    ? amountWords(1, line.unit)
    : [amount, shelfUnit(line.unit)].filter((part) => part !== "").join(" ");
}

/** "About 9 days left", "Runs out today", or nothing when nothing is eating it. */
export function shelfDays(line: Pick<FeedShelfLine, "daysLeft" | "onHand">): string | undefined {
  if (line.onHand <= 0) return "None left";
  if (line.daysLeft === undefined) return undefined;
  if (line.daysLeft === 0) return "Runs out today";
  return `About ${line.daysLeft} day${line.daysLeft === 1 ? "" : "s"} left`;
}

/** "round bales", "bags", "lb": what a count is counted in. Nothing for `each`. */
export function shelfUnit(unit: FeedType["unit"]): string {
  if (unit === "each") return "";
  const word = unit.replace(/_/g, " ");
  return unit === "lb" || unit === "oz" ? word : `${word}s`;
}
