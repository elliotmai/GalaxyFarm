"use client";

import { useMemo } from "react";

import {
  herdDemand,
  projectHay,
  type FeedConsumption,
  type FeedPurchase,
  type FeedType,
  type FlockScope,
  type HayProjection,
} from "@galaxy-farm/module-feed";
import { isOnFarm, type Animal, type FeedingPlan, type Ulid } from "@galaxy-farm/core";

import { usePlanFlocks } from "@/app/(admin)/_components/feeding-plan-editor";
import { useRecords } from "@/lib/local/use-records";

/**
 * How long the hay lasts, read from the device (feed §5.3).
 *
 * The one place the Feed screen and Today both get their hay number, so the
 * two cannot disagree: the same plans, the same animals on the place, the same
 * flocks, the same ledger. The arithmetic is `projectHay` in the feed module.
 */

export interface HayInput {
  readonly feeds: readonly FeedType[];
  readonly purchases: readonly FeedPurchase[];
  readonly consumption: readonly FeedConsumption[];
  readonly plans: readonly FeedingPlan[];
  readonly animals: readonly Pick<Animal, "id" | "status">[];
  readonly flocks: readonly FlockScope[];
  readonly now: Date;
}

/** Only the animals on the place are eating; only active plans count. */
export function computeHay(input: HayInput): HayProjection {
  const activePlans = input.plans.filter((plan) => plan.active);
  const scope = input.animals
    .filter((animal) => isOnFarm(animal))
    .map((animal) => ({ id: animal.id }));
  const demand = herdDemand({
    plans: activePlans,
    feeds: input.feeds,
    animals: scope,
    flocks: input.flocks,
  });
  return projectHay({
    feeds: input.feeds,
    purchases: input.purchases,
    consumption: input.consumption,
    demandPerDay: demand.perDay,
    plans: activePlans,
    animals: scope,
    now: input.now,
  });
}

export function useHayProjection(propertyId: Ulid, now: Date): HayProjection {
  const query = { propertyId };
  const { records: feeds } = useRecords<FeedType>("feedTypes", query);
  const { records: purchases } = useRecords<FeedPurchase>("feedPurchases", query);
  const { records: consumption } = useRecords<FeedConsumption>("feedConsumption", query);
  const { records: plans } = useRecords<FeedingPlan>("feedingPlans", query);
  const { records: animals } = useRecords<Animal>("animals", query);
  const planFlocks = usePlanFlocks(propertyId);

  // Memoised to the minute, as the Feed screen does: a projection is a day's
  // precision and a re-render should not walk every entry again.
  const minute = Math.floor(now.getTime() / 60_000);
  return useMemo(() => {
    const flocks = planFlocks.map((flock) => ({ id: flock.id, heads: flock.heads }));
    return computeHay({
      feeds,
      purchases,
      consumption,
      plans,
      animals,
      flocks,
      now: new Date(minute * 60_000),
    });
  }, [feeds, purchases, consumption, plans, animals, planFlocks, minute]);
}

export interface HayStatus {
  /** `out` when there is none left or the records are negative; `low` when it is inside the lead time. */
  readonly level: "out" | "low" | "fine" | "unknown";
  readonly title: string;
  readonly line: string;
}

/** What Today says about the hay, in words. `fine` and `unknown` raise nothing. */
export function hayStatus(projection: HayProjection): HayStatus {
  const lbs = projection.poundsOnHand;
  if (projection.lines.length === 0) {
    return { level: "unknown", title: "No hay on file", line: "" };
  }
  if (lbs === undefined) {
    return {
      level: "unknown",
      title: "Hay cannot be counted",
      line: `${projection.unweighed.length} bale feed${projection.unweighed.length === 1 ? "" : "s"} with no weight`,
    };
  }
  const unplanned =
    projection.unplanned.length === 0
      ? ""
      : ` · ${projection.unplanned.length} animal${projection.unplanned.length === 1 ? "" : "s"} on no hay plan`;
  const pounds = `${Math.round(lbs).toLocaleString("en-US")} lb on hand`;

  if (lbs <= 0 || projection.lines.some((line) => line.bales < 0)) {
    return { level: "out", title: "Hay is out", line: `${pounds}${unplanned}` };
  }
  if (!projection.low) {
    return { level: "fine", title: "Hay is fine", line: `${pounds}${unplanned}` };
  }
  const days = projection.daysLeft;
  const title =
    days === undefined
      ? "Hay is low"
      : days === 0
        ? "Hay runs out today"
        : `Hay runs out in ${days} day${days === 1 ? "" : "s"}`;
  return { level: "low", title, line: `${pounds}${unplanned}` };
}
