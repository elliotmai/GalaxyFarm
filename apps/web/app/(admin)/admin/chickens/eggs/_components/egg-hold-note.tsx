"use client";

import { Callout } from "@galaxy-farm/ui";
import type { FeedingPlan, Ulid } from "@galaxy-farm/core";
import type { FeedType } from "@galaxy-farm/module-feed";
import {
  eggHoldLine,
  eggHoldOn,
  eggHoldUntil,
  type EggHold,
  type Flock,
} from "@galaxy-farm/module-poultry";

import { fromDateInput } from "@/lib/date-input";
import { useRecords } from "@/lib/local/use-records";

/** The feeds and feeding plans an egg hold is read from (POULTRY-R28). */
export function useHoldSources(propertyId: Ulid) {
  const query = { propertyId };
  const { records: feeds } = useRecords<FeedType>("feedTypes", query);
  const { records: plans } = useRecords<FeedingPlan>("feedingPlans", query);
  return { feeds, plans };
}

/** Why one hold is on, in a sentence: the bottle, or that the feed is medicated. */
function why(hold: EggHold): string {
  if (hold.source === "medicine") return `${hold.product}.`;
  return hold.notForLayers ? "A medicated feed, not for laying hens." : "A medicated feed.";
}

/**
 * Said at the basket, where the eggs are counted (POULTRY-R12).
 *
 * Collecting is never stopped: held eggs are still laid, and still counted.
 * This says which basket to keep apart, on the form somebody is holding when
 * it matters. Nothing when the day or the flock is clear.
 */
export function EggHoldNote({
  flocks,
  flockId,
  day,
  propertyId,
}: {
  readonly flocks: readonly Flock[];
  /** The flock the basket is from; empty for the whole place. */
  readonly flockId: string;
  /** The day collected, as the date field holds it. */
  readonly day: string;
  readonly propertyId: Ulid;
}) {
  const { feeds, plans } = useHoldSources(propertyId);
  const on = fromDateInput(day);
  if (on === undefined) return null;

  const holds = flocks
    .filter((flock) => flock.active && (flockId === "" || flock.id === flockId))
    .flatMap((flock) => eggHoldOn(flock, feeds, plans, on) ?? []);
  const [only] = holds;
  if (only === undefined) return null;

  return (
    <Callout
      tone="danger"
      title={
        holds.length === 1
          ? `Eggs from ${only.flockName} are ${eggHoldUntil(only)}`
          : "Eggs from these flocks are held"
      }
    >
      {holds.length === 1 ? null : (
        <ul className="flex flex-col gap-1">
          {holds.map((hold) => (
            <li key={hold.flockId}>{eggHoldLine(hold)}</li>
          ))}
        </ul>
      )}
      <p>
        {holds.length === 1 ? `${why(only)} ` : ""}
        Count them as usual, and keep them out of what is sold or given away.
      </p>
    </Callout>
  );
}
