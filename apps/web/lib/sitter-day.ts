import {
  choreDaySheet,
  type ChoreDayInput,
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

/**
 * A helper's day: the chores, the feedings and the egg round.
 *
 * One derivation for the sitter's own page and the barn's Housesitter board,
 * so the two list the same rows. Feedings come from the plans and the egg
 * round from the flocks; a list built from tasks and templates alone leaves
 * every feeding off until somebody has ticked it somewhere else.
 */
export function sitterDaySheet(
  records: {
    readonly propertyId: Ulid;
    readonly tasks: readonly Task[];
    readonly templates: readonly ChoreTemplate[];
    readonly plans: readonly FeedingPlan[];
    readonly zones: readonly Zone[];
    readonly feeds: readonly FeedType[];
    readonly flocks: readonly Flock[];
    readonly flockAdjustments: readonly FlockAdjustment[];
  },
  day: Date,
  now: Date,
  /** What only the forecast knows: its own chores, and its say over weather templates. */
  weather: Pick<ChoreDayInput, "derived" | "weather" | "weatherArrives"> = {},
): ChoreEntry[] {
  const { propertyId, zones } = records;
  return choreDaySheet(
    {
      tasks: records.tasks,
      templates: records.templates,
      ...weather,
      derived: [
        // The same words the server rebuilds a tick from (`feedingOccurrences`).
        ...feedingChoresFor(
          records.plans,
          feedingChoreText({ zones, feeds: records.feeds, propertyId }),
          day,
          now,
        ),
        ...eggChoresFor(
          { flocks: records.flocks, adjustments: records.flockAdjustments, zones },
          day,
          now,
        ),
        ...(weather.derived ?? []),
      ],
    },
    day,
    now,
  );
}
