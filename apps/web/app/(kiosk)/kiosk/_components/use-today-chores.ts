"use client";

import { useMemo } from "react";

import {
  choreDaySheet,
  type Animal,
  type ChoreEntry,
  type ChoreTemplate,
  type FeedingPlan,
  type Task,
  type Ulid,
  type Zone,
} from "@galaxy-farm/core";
import type { FeedType } from "@galaxy-farm/module-feed";
import type { Flock, FlockAdjustment } from "@galaxy-farm/module-poultry";

import { eggChoresFor } from "@/lib/egg-chores";
import { feedingChoresFor, feedingChoreText } from "@/lib/feeding-chores";
import { cattleFeedingKeys, collapseFeedingRounds, type FeedingRound } from "@/lib/feeding-rounds";
import { useRecords } from "@/lib/local/use-records";
import { useWeatherChores } from "@/lib/use-weather-chores";

/**
 * Today's chores as this device's own store sees them.
 *
 * One derivation for the chores board and the home screen's count, so the
 * number on the tile is the number on the board behind it. Feeding comes as
 * one round per part of the day for the cattle; the pens are on the Feed Room board.
 */
export function useTodayChores(propertyId: Ulid): {
  readonly entries: readonly ChoreEntry[];
  readonly rounds: ReadonlyMap<string, FeedingRound>;
  readonly animals: readonly Animal[];
  readonly zones: readonly Zone[];
  readonly today: Date;
  readonly loading: boolean;
} {
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: tasks, loading } = useRecords<Task>("tasks", query);
  const { records: templates } = useRecords<ChoreTemplate>("choreTemplates", query);
  const { records: zones } = useRecords<Zone>("zones", query);
  const { records: animals } = useRecords<Animal>("animals", query);
  // Feeding is derived from the plans (§2), here as on every other surface.
  const { records: plans } = useRecords<FeedingPlan>("feedingPlans", query);
  const { records: feeds } = useRecords<FeedType>("feedTypes", query);
  // The egg round rides the flocks (§5.4), not a template.
  const { records: flocks } = useRecords<Flock>("flocks", query);
  const { records: flockAdjustments } = useRecords<FlockAdjustment>("flockAdjustments", query);

  const today = useMemo(() => new Date(), []);
  // The weather's chores — tank covers, ice, the tender beds on a frost night
  // — read the way Today reads them, so the barn board asks on the same
  // evenings the phone does.
  const weather = useWeatherChores(propertyId, today, today);
  const { entries, rounds } = useMemo(() => {
    const derived = feedingChoresFor(
      plans,
      feedingChoreText({ zones, feeds, animals }),
      today,
      today,
    );
    const sheet = choreDaySheet(
      {
        tasks,
        templates,
        derived: [
          ...derived,
          ...eggChoresFor({ flocks, adjustments: flockAdjustments, zones }, today, today),
          ...weather.derived,
        ],
        weather: weather.weather,
        weatherArrives: weather.arrives,
      },
      today,
      today,
    );
    return collapseFeedingRounds(sheet, cattleFeedingKeys(plans, today));
  }, [
    tasks,
    templates,
    plans,
    zones,
    feeds,
    animals,
    flocks,
    flockAdjustments,
    today,
    weather.derived,
    weather.weather,
    weather.arrives,
  ]);

  return { entries, rounds, animals, zones, today, loading };
}
