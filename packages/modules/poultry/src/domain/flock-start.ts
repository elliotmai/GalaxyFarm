import {
  addCalendarDays,
  daysBetween,
  projectedId,
  startOfDay,
  type CalendarEntry,
} from "@galaxy-farm/core";

import type { BrooderReading, Flock } from "./flock.js";

/**
 * A flock's first weeks (POULTRY-R9, R10, R11): the brooder guide and the day
 * to switch to layer feed.
 *
 * Both are guides, never rules. The design refuses brooder ranges as rules
 * until a source is read in full (Q21), so the guide is shown beside a reading
 * and nothing is flagged against it; the chicks' spread under the lamp says
 * more than the number.
 */

/** Weeks the extension guide is read for: 92 to 95 °F in week one, about 5 °F less a week. */
const GUIDE_WEEKS = 4;
const WEEK_ONE = { low: 92, high: 95 } as const;
const STEP_DOWN_F = 5;

/** Layer feed from about 18 weeks, or the first egg if that comes first. */
export const LAYER_FEED_WEEKS = 18;

export interface BrooderGuide {
  /** Week of age, from 1, counted from the day they arrived. */
  readonly week: number;
  readonly low: number;
  readonly high: number;
}

/**
 * The guide for chicks on a day, counted from their arrival as day-olds, or
 * undefined past week four (the source's later figures are not read yet) or
 * with no arrival day.
 */
export function brooderGuide(arrivedOn: Date | undefined, on: Date): BrooderGuide | undefined {
  if (arrivedOn === undefined) return undefined;
  const days = daysBetween(startOfDay(arrivedOn), startOfDay(on));
  if (days < 0) return undefined;
  const week = Math.floor(days / 7) + 1;
  if (week > GUIDE_WEEKS) return undefined;
  const less = STEP_DOWN_F * (week - 1);
  return { week, low: WEEK_ONE.low - less, high: WEEK_ONE.high - less };
}

/** "Guide for week 2: about 87 to 90 °F" */
export function brooderGuideWords(guide: BrooderGuide): string {
  return `Guide for week ${guide.week}: about ${guide.low} to ${guide.high} °F`;
}

/** The newest reading, or undefined. */
export function lastBrooderReading(
  readings: readonly BrooderReading[] | undefined,
): BrooderReading | undefined {
  return [...(readings ?? [])].sort(
    (a, b) => new Date(b.takenOn).getTime() - new Date(a.takenOn).getTime(),
  )[0];
}

/** About 18 weeks from arrival as day-olds: the day offered for the layer feed switch. */
export function suggestedLayerFeedOn(arrivedOn: Date): Date {
  return addCalendarDays(startOfDay(arrivedOn), LAYER_FEED_WEEKS * 7);
}

/** The feed switch reminder: on the due list until the switch is marked done. */
export function feedSwitchCalendarEntries(flocks: readonly Flock[]): CalendarEntry[] {
  const entries: CalendarEntry[] = [];
  for (const flock of flocks) {
    if (flock.deletedAt !== undefined || !flock.active) continue;
    if (flock.layerFeedOn === undefined || flock.layerFeedStartedOn !== undefined) continue;
    entries.push({
      id: projectedId("feed_switch", "flocks", flock.id),
      kind: "feed_switch",
      module: "poultry",
      title: `${flock.name}: switch to layer feed`,
      detail: "From starter or grower; sooner if they start to lay",
      at: flock.layerFeedOn,
      allDay: true,
      source: { entity: "flocks", id: flock.id },
    });
  }
  return entries;
}
