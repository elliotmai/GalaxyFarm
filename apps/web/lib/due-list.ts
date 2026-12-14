import {
  dueList,
  dueWhen,
  DEFAULT_TANK_MINIMUM_INCHES,
  resolveWatchSettings,
  startOfDay,
  type DueItem,
  type DueListOptions,
} from "@galaxy-farm/core";
import type { TankRule } from "@galaxy-farm/module-cattle";

import { projectedCalendarEntries, type CalendarSources } from "@/lib/calendar";

/**
 * The farm's due list (design requirements 2026-12-10, X-R2, build step 1).
 *
 * One function, called on the device for Today and the barn board and on the
 * server for the hourly notices. It reads the same calendar rows the calendar
 * shows, so a thing cannot be due in one place and missing from another.
 */

/** How often the semen tank is read and how low is too low, from the farm's settings. */
export function tankRule(watchSettings: unknown): TankRule {
  const settings = resolveWatchSettings(watchSettings);
  const maker = settings.tankMinimumInches;
  return {
    checkEveryDays: settings.tankCheckDays,
    // The higher of 6 inches and the maker's minimum (question 11, AI-R6).
    minimumInches: Math.max(DEFAULT_TANK_MINIMUM_INCHES, maker ?? 0),
    minimumIsDefault: maker === undefined || maker < DEFAULT_TANK_MINIMUM_INCHES,
    ...(settings.tankHoldingDays === undefined ? {} : { holdingDays: settings.tankHoldingDays }),
  };
}

/**
 * The line under a due row: how far off it is, then its detail.
 *
 * An alert says only what is at risk. Its date is the reading that raised it,
 * and "12 days late" would be the wrong thing to say about a tank. A tank
 * nobody has read is dated from the day its straws went in, and counting days
 * from that would be a number nobody chose.
 */
export function dueLine(item: DueItem): string {
  const when = dueWhen(item.daysLeft);
  const neverRead = item.kind === "tank_check" && item.source?.entity !== "tankReadings";
  return [
    item.urgent || neverRead ? undefined : when.charAt(0).toUpperCase() + when.slice(1),
    item.detail,
  ]
    .filter((part) => part !== undefined && part !== "")
    .join(" · ");
}

/** What the caller has loaded. Anything left out is read as empty. */
export type DueSources = Pick<CalendarSources, "propertyId"> &
  Partial<Omit<CalendarSources, "propertyId">>;

const NOTHING = {
  animals: [],
  breedings: [],
  calvings: [],
  protocols: [],
  health: [],
  meds: [],
  candidates: [],
  feeds: [],
  purchases: [],
  consumption: [],
  plans: [],
  assignments: [],
  equipment: [],
  maintenanceRules: [],
  maintenanceLogs: [],
  meterReadings: [],
  tasks: [],
  choreTemplates: [],
} satisfies Omit<CalendarSources, "propertyId">;

export function farmDueList(
  sources: DueSources,
  now: Date,
  options: DueListOptions = {},
): DueItem[] {
  const wall = options.wall ?? ((instant: Date) => instant);
  const entries = projectedCalendarEntries(
    { ...NOTHING, ...sources },
    // No days to walk: chores are not reminders, they have their own list.
    { from: startOfDay(wall(now)), days: 0, now },
  );
  return dueList(entries, now, options);
}
