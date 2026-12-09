import { plansForAnimal, type FeedingPlan, type Ulid } from "@galaxy-farm/core";

import { poundsOf, type FeedType, type HayKind } from "./feed-type.js";
import {
  isProjectionLow,
  projectFeed,
  reorderOn,
  runOutDate,
  type FeedConsumption,
  type FeedProjection,
  type FeedPurchase,
} from "./inventory.js";
import type { DemandScope } from "./allocation.js";

/**
 * How long the hay lasts (spec §5.3, hay projection).
 *
 * The bale stock is an ordinary hay feed type: a category `hay`, a unit of
 * round or square bale, and a `hayKind` of hay or alfalfa. The shape is the
 * unit, so the bale screen records nothing the feed ledger does not already
 * hold: adding bales is a purchase, a recount is a correction, and bales used
 * are an extra. This module adds only the pounds and the total across kinds.
 *
 * Demand is the same number the run-out projection reads (`herdDemand`), so
 * the hay total and each hay feed's own run-out date cannot disagree.
 */

/** A hay feed: the category `hay`, counted in bales. */
export function isHayFeed(feed: Pick<FeedType, "category" | "unit">): boolean {
  return feed.category === "hay" && (feed.unit === "round_bale" || feed.unit === "square_bale");
}

/** The kind and shape the bale screen shows for a hay feed. */
export function haySpec(feed: Pick<FeedType, "hayKind" | "unit">): {
  readonly kind: HayKind;
  readonly shape: "round" | "square";
} {
  return {
    // A hay feed with no kind written down is grass hay: the common case, and
    // the one the barn already calls "hay".
    kind: feed.hayKind ?? "hay",
    shape: feed.unit === "square_bale" ? "square" : "round",
  };
}

/**
 * Pounds in one bale of this feed.
 *
 * The load's own weight when somebody weighed a load (the average over the
 * loads that say, by count), else the feed's estimate. Undefined when neither
 * exists: a made-up bale weight becomes a run-out date somebody drives to town
 * on, so the projection says it cannot tell rather than guess.
 */
export function poundsPerBale(
  feed: Pick<FeedType, "id" | "unit" | "estWeightLbPerUnit">,
  purchases: readonly FeedPurchase[],
): number | undefined {
  let bales = 0;
  let pounds = 0;
  for (const purchase of purchases) {
    if (purchase.feedTypeId !== feed.id || purchase.weightLbPerUnit === undefined) continue;
    bales += purchase.quantity;
    pounds += purchase.quantity * purchase.weightLbPerUnit;
  }
  if (bales > 0) return pounds / bales;
  return poundsOf(feed, 1);
}

/**
 * Where a hay line's daily rate came from.
 *
 * `plan`: an active feeding plan feeds this feed, so its demand is the rate.
 * `past-use`: no plan feeds it, so the rate is learned from the "Used" entries
 * in the ledger (see `learnedDailyUse`). `none`: neither, so no run-out date.
 */
export type DailyBasis = "plan" | "past-use" | "none";

export interface HayLine {
  readonly feedTypeId: Ulid;
  readonly name: string;
  readonly kind: HayKind;
  readonly shape: "round" | "square";
  /** Bales on hand after what the plans have eaten since the last count. */
  readonly bales: number;
  readonly balesPerDay: number;
  readonly dailyBasis: DailyBasis;
  readonly poundsPerBale: number | undefined;
  readonly poundsOnHand: number | undefined;
  readonly poundsPerDay: number | undefined;
  readonly projection: FeedProjection;
}

export interface HayProjection {
  readonly lines: readonly HayLine[];
  /** Pounds across every hay line; undefined when any line has no weight. */
  readonly poundsOnHand: number | undefined;
  readonly poundsPerDay: number;
  /** Days of hay left at the plans' rate; undefined when nothing is eaten or a weight is missing. */
  readonly daysLeft: number | undefined;
  /**
   * Days of hay left counted in bales, the least across the lines that are
   * being eaten. Works without weights, so a count can still say when.
   */
  readonly balesDaysLeft: number | undefined;
  readonly runsOutOn: Date | undefined;
  /** The hay feeds with no weight to count them by. */
  readonly unweighed: readonly Ulid[];
  /** Animals on the place that no active plan feeds, so their hay is not in the demand. */
  readonly unplanned: readonly Ulid[];
  /**
   * True when the hay will run out inside the reorder lead time of the
   * slowest supplier, or a bale count is at or under its reorder point.
   */
  readonly low: boolean;
}

export interface HayInput {
  readonly feeds: readonly FeedType[];
  readonly purchases: readonly FeedPurchase[];
  readonly consumption: readonly FeedConsumption[];
  /** Per feed type, per day, in the feed's own unit — `herdDemand(...).perDay`. */
  readonly demandPerDay: ReadonlyMap<Ulid, number>;
  readonly plans: readonly FeedingPlan[];
  readonly animals: readonly DemandScope[];
  readonly now: Date;
}

/** Animals on the place that no active plan feeds. */
export function unplannedAnimals(
  animals: readonly DemandScope[],
  plans: readonly FeedingPlan[],
): Ulid[] {
  return animals
    .filter((animal) => plansForAnimal(plans, animal.id).length === 0)
    .map((animal) => animal.id);
}

/** Days in a ledger day, as the feed module counts them. */
const DAY_MS = 86_400_000;

/**
 * The daily use a feed has been running at, learned from its "Used" entries.
 *
 * A "Used" entry is feed the plans did not account for (`extra`). With no
 * feeding plan to say what goes out, the average of what has been logged is
 * the only evidence there is: the total logged, over the days since the first
 * entry (at least one day). Zero when nothing has been logged.
 */
export function learnedDailyUse(
  feedTypeId: Ulid,
  consumption: readonly FeedConsumption[],
  now: Date,
): number {
  let total = 0;
  let earliest: Date | undefined;
  for (const entry of consumption) {
    if (entry.feedTypeId !== feedTypeId || entry.kind !== "extra") continue;
    if (entry.usedOn.getTime() > now.getTime()) continue;
    total += entry.quantity;
    if (earliest === undefined || entry.usedOn.getTime() < earliest.getTime()) {
      earliest = entry.usedOn;
    }
  }
  if (earliest === undefined || total <= 0) return 0;
  const days = Math.max(1, (now.getTime() - earliest.getTime()) / DAY_MS);
  return total / days;
}

/**
 * One feed's projection, with the rate the hay line should use.
 *
 * Where a plan feeds the feed, this is `projectFeed` as it always was. Where no
 * plan feeds it and hay has been logged as used, the on-hand is the same
 * (the logged uses are already taken off in `onHand`) but the rate is the
 * learned one, so the run-out date and order date follow from that rate.
 * Shared by `projectHay` and the Feed shed so the two never disagree.
 */
export function feedProjectionWithPastUse(
  feed: FeedType,
  purchases: readonly FeedPurchase[],
  consumption: readonly FeedConsumption[],
  demandPerDay: ReadonlyMap<Ulid, number>,
  plans: readonly FeedingPlan[],
  now: Date,
): { readonly projection: FeedProjection; readonly basis: DailyBasis } {
  const base = projectFeed(feed, purchases, consumption, demandPerDay, now);
  const planned = plans.some((plan) => plan.lines.some((line) => line.feedTypeId === feed.id));
  if (planned) return { projection: base, basis: "plan" };
  if (!isHayFeed(feed)) return { projection: base, basis: "none" };

  const learned = learnedDailyUse(feed.id, consumption, now);
  if (learned <= 0) return { projection: base, basis: "none" };

  const runsOutOn = runOutDate(base.onHand, learned, now);
  const orderBy = reorderOn(feed, runsOutOn);
  return {
    projection: {
      ...base,
      dailyDemand: learned,
      runsOutOn,
      orderBy,
      orderNow: orderBy !== undefined && now >= orderBy,
    },
    basis: "past-use",
  };
}

/** The hay on the place, in pounds and days. Pure: every input is passed in. */
export function projectHay(input: HayInput): HayProjection {
  const hayFeeds = input.feeds.filter((feed) => feed.active && isHayFeed(feed));

  const lines: HayLine[] = hayFeeds.map((feed) => {
    const { projection, basis } = feedProjectionWithPastUse(
      feed,
      input.purchases,
      input.consumption,
      input.demandPerDay,
      input.plans,
      input.now,
    );
    const perBale = poundsPerBale(feed, input.purchases);
    const spec = haySpec(feed);
    return {
      feedTypeId: feed.id,
      name: feed.name,
      kind: spec.kind,
      shape: spec.shape,
      bales: projection.onHand,
      balesPerDay: projection.dailyDemand,
      dailyBasis: basis,
      poundsPerBale: perBale,
      poundsOnHand: perBale === undefined ? undefined : projection.onHand * perBale,
      poundsPerDay: perBale === undefined ? undefined : projection.dailyDemand * perBale,
      projection,
    };
  });

  const unweighed = lines
    .filter((line) => line.poundsOnHand === undefined)
    .map((l) => l.feedTypeId);
  const weighed = unweighed.length === 0;
  const poundsOnHand = weighed
    ? lines.reduce((sum, line) => sum + (line.poundsOnHand ?? 0), 0)
    : undefined;
  const poundsPerDay = lines.reduce((sum, line) => sum + (line.poundsPerDay ?? 0), 0);

  const daysLeft =
    poundsOnHand === undefined || poundsPerDay <= 0
      ? undefined
      : Math.max(0, Math.floor(poundsOnHand / poundsPerDay));
  const balesDaysLeft = lines.reduce<number | undefined>((least, line) => {
    if (line.balesPerDay <= 0) return least;
    const days = Math.max(0, Math.floor(line.bales / line.balesPerDay));
    return least === undefined ? days : Math.min(least, days);
  }, undefined);
  const runsOutOn =
    poundsOnHand === undefined ? undefined : runOutDate(poundsOnHand, poundsPerDay, input.now);

  const leadDays = lines.reduce(
    (max, line) =>
      Math.max(max, hayFeeds.find((feed) => feed.id === line.feedTypeId)?.reorderLeadDays ?? 0),
    0,
  );
  const runningOut = daysLeft !== undefined && daysLeft <= leadDays;

  return {
    lines,
    poundsOnHand,
    poundsPerDay,
    daysLeft,
    balesDaysLeft,
    runsOutOn,
    unweighed,
    unplanned: unplannedAnimals(input.animals, input.plans),
    // The same rule the Feed shed uses for each feed (`isProjectionLow`), so
    // Today and the shed cannot disagree about a bale feed being low.
    low:
      lines.length > 0 &&
      (lines.some((line) => isProjectionLow(line.projection, input.now)) ||
        runningOut ||
        (weighed && poundsOnHand !== undefined && poundsOnHand <= 0)),
  };
}
