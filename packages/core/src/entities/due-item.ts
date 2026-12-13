import { daysBetween, startOfDay } from "../value-objects/date-range.js";

import type { CalendarEntry, CalendarEventKind, CalendarModule } from "./calendar-event.js";
import type { Ulid } from "../types/ids.js";

/**
 * The one due list (design requirements 2026-12-10, X-R2, build step 1).
 *
 * Every module already projects its dated work onto the calendar. The due list
 * is the same rows read a second way: not "what falls in March" but "what is
 * coming up soon enough to say something about". Today, the barn board and the
 * morning notice all read this one list, so a thing cannot be due on one of
 * them and missing from another.
 *
 * Nothing here is stored. A row leaves the list when the record behind it
 * changes (the oil change is logged, the registration date is moved), which is
 * the only way it can leave without somebody ticking a second box.
 */

/**
 * Who a notice is for.
 *
 * One ntfy topic per kind of person, open to anyone on the farm (the owner's
 * answer to question 4, 2026-12-10). The sitter gets none.
 */
export const REMINDER_AUDIENCES = ["owner", "breeder"] as const;
export type ReminderAudience = (typeof REMINDER_AUDIENCES)[number];

export interface DueRule {
  /** How many days ahead the row joins the list. */
  readonly showDays: number;
  /** How many days out a notice goes. The day itself always gets one. */
  readonly remindDays: readonly number[];
  /**
   * How many days past its day the row stays on the list, as late.
   *
   * Work that stays owed until somebody does it (an oil change) never drops. A
   * date that simply passes (a withdrawal ending) is gone the next morning, and
   * one whose record cannot say it was done (a booster) leaves after a while
   * instead of nagging for good.
   */
  readonly lateDays: number;
  readonly audience: readonly ReminderAudience[];
  /** Said at once, not kept for the morning list. */
  readonly urgent?: boolean;
}

/**
 * Which calendar kinds are reminders, and how each one behaves.
 *
 * A kind that is not here is not on the due list: chores, protocol steps, the
 * calving watch and feed already have their own place on Today. A show's
 * entries-close day is typed in (build step 11) but not yet a reminder.
 */
export const DUE_RULES: Readonly<Partial<Record<CalendarEventKind, DueRule>>> = {
  // EQUIP-R8: to the owner and Dad, a week ahead.
  maintenance_due: {
    showDays: 7,
    remindDays: [7],
    lateDays: Infinity,
    audience: ["owner", "breeder"],
  },
  // EQUIP-R13: 30 days ahead.
  paper_expiry: { showDays: 30, remindDays: [30, 7], lateDays: Infinity, audience: ["owner"] },
  // SHOW-R2: 14, 7 and 1 days out.
  withdrawal_end: { showDays: 14, remindDays: [14, 7, 1], lateDays: 0, audience: ["owner"] },
  booster_due: { showDays: 7, remindDays: [7], lateDays: 7, audience: ["owner"] },
  preg_check_due: {
    showDays: 7,
    remindDays: [7],
    lateDays: 14,
    audience: ["owner", "breeder"],
  },
  med_expiration: { showDays: 30, remindDays: [30], lateDays: Infinity, audience: ["owner"] },
  // POULTRY-R9: starter or grower to layer feed. Hers only; he does not keep poultry.
  feed_switch: { showDays: 7, remindDays: [7, 1], lateDays: Infinity, audience: ["owner"] },
  // AI-R5: the nitrogen check.
  tank_check: { showDays: 7, remindDays: [7], lateDays: Infinity, audience: ["owner", "breeder"] },
  // AI-R6, AI-R7: the straws are at risk.
  tank_alert: {
    showDays: 30,
    remindDays: [],
    lateDays: Infinity,
    audience: ["owner", "breeder"],
    urgent: true,
  },
};

export interface DueItem {
  /** The calendar row's id, so the two can be matched. */
  readonly id: string;
  readonly kind: CalendarEventKind;
  readonly module: CalendarModule;
  readonly title: string;
  readonly detail?: string | undefined;
  readonly dueOn: Date;
  /** Whole days until its day: 0 is today, negative is late. */
  readonly daysLeft: number;
  readonly late: boolean;
  readonly urgent: boolean;
  /** Whether today is one of the days a notice goes out for it. */
  readonly remindToday: boolean;
  readonly audience: readonly ReminderAudience[];
  readonly source?: { readonly entity: string; readonly id: Ulid } | undefined;
}

export interface DueListOptions {
  readonly rules?: Readonly<Partial<Record<CalendarEventKind, DueRule>>>;
  /**
   * Turns an instant into the farm's wall clock.
   *
   * A device is already on it. The server is not, so the daily job passes the
   * farm's time zone here; without it "today" would be the server's day and a
   * notice would go out a day early every evening.
   */
  readonly wall?: (instant: Date) => Date;
}

/**
 * What is due, soonest first, with anything urgent on top.
 *
 * `entries` are calendar rows as the modules project them. Rows of a kind with
 * no rule are ignored, so the whole calendar can be passed in.
 */
export function dueList(
  entries: readonly CalendarEntry[],
  now: Date,
  options: DueListOptions = {},
): DueItem[] {
  const rules = options.rules ?? DUE_RULES;
  const wall = options.wall ?? ((instant: Date) => instant);
  const today = startOfDay(wall(now));
  const items: DueItem[] = [];

  for (const entry of entries) {
    const rule = rules[entry.kind];
    if (rule === undefined) continue;

    const daysLeft = daysBetween(today, startOfDay(wall(entry.at)));
    if (daysLeft > rule.showDays || daysLeft < -rule.lateDays) continue;

    const urgent = rule.urgent === true;
    items.push({
      id: entry.id,
      kind: entry.kind,
      module: entry.module,
      title: entry.title,
      detail: entry.detail,
      dueOn: entry.at,
      daysLeft,
      late: daysLeft < 0,
      urgent,
      remindToday: !urgent && (daysLeft === 0 || rule.remindDays.includes(daysLeft)),
      audience: rule.audience,
      source: entry.source,
    });
  }

  return items.sort(
    (left, right) =>
      Number(right.urgent) - Number(left.urgent) ||
      left.daysLeft - right.daysLeft ||
      left.title.localeCompare(right.title) ||
      left.id.localeCompare(right.id),
  );
}

/** "today", "tomorrow", "in 6 days", "3 days late": how far off a row is, in words. */
export function dueWhen(daysLeft: number): string {
  if (daysLeft === 0) return "today";
  if (daysLeft === 1) return "tomorrow";
  if (daysLeft > 1) return `in ${daysLeft} days`;
  if (daysLeft === -1) return "1 day late";
  return `${-daysLeft} days late`;
}
