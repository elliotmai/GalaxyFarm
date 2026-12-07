import { plansForAnimal, type FeedingPlan, type Ulid } from "@galaxy-farm/core";

import { poundsOf, type FeedType, type HayKind } from "./feed-type.js";
import {
  projectFeed,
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

export interface HayLine {
  readonly feedTypeId: Ulid;
  readonly name: string;
  readonly kind: HayKind;
  readonly shape: "round" | "square";
  /** Bales on hand after what the plans have eaten since the last count. */
  readonly bales: number;
  readonly balesPerDay: number;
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

/** The hay on the place, in pounds and days. Pure: every input is passed in. */
export function projectHay(input: HayInput): HayProjection {
  const hayFeeds = input.feeds.filter((feed) => feed.active && isHayFeed(feed));

  const lines: HayLine[] = hayFeeds.map((feed) => {
    const projection = projectFeed(
      feed,
      input.purchases,
      input.consumption,
      input.demandPerDay,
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
  const runsOutOn =
    poundsOnHand === undefined ? undefined : runOutDate(poundsOnHand, poundsPerDay, input.now);

  const leadDays = lines.reduce(
    (max, line) =>
      Math.max(max, hayFeeds.find((feed) => feed.id === line.feedTypeId)?.reorderLeadDays ?? 0),
    0,
  );
  const countLow = lines.some(
    (line) =>
      line.projection.orderNow || line.projection.belowThreshold || line.projection.onHand < 0,
  );
  const runningOut = daysLeft !== undefined && daysLeft <= leadDays;

  return {
    lines,
    poundsOnHand,
    poundsPerDay,
    daysLeft,
    runsOutOn,
    unweighed,
    unplanned: unplannedAnimals(input.animals, input.plans),
    low:
      lines.length > 0 &&
      (countLow || runningOut || (weighed && poundsOnHand !== undefined && poundsOnHand <= 0)),
  };
}
