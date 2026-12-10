import type { Animal, Ulid } from "@galaxy-farm/core";
import {
  bredInGroup,
  daysBetween,
  groupCattle,
  HEAT_CHECK_DAYS_AFTER_SHOT,
  heatWatchStartFor,
  liveHeat,
  lutalyseGivenAt,
  type BreedingGroup,
  type GroupFacts,
} from "@galaxy-farm/module-cattle";

/**
 * Heat-check reminders after the Lutalyse shot (Eli, 2026-12-03: "heat check
 * every 3 hours 7am-11pm, ending when all cattle in the group are either bred
 * or picked up").
 *
 * Nothing is sent until the Lutalyse is marked given. Then, from the morning
 * two days after the shot day (shot Wednesday, first check Friday), the phone is nudged every three hours through the day:
 * 7 AM, 10 AM, 1 PM, 4 PM, 7 PM and 10 PM, nothing overnight. It stops once
 * every cow still on the place is bred (or carrying from before), or the group
 * is closed. A cow picked up drops out of the group, so she no longer counts.
 * As a backstop for a forgotten "bred" tap, it also stops 14 days after the
 * shot, past any heat the protocol brings on.
 *
 * Everything here is on the farm's wall clock (see `farm-time.ts`): the caller
 * hands in `wallNow` and gets wall-clock slot times back.
 */

/** The farm's heat-check times, as hours on its own clock: every 3 hours, 7 AM to 10 PM. */
export const HEAT_CHECK_HOURS = [7, 10, 13, 16, 19, 22] as const;

/** The backstop: no reminders this long after the shot, whatever is left unbred. */
export const HEAT_WATCH_MAX_DAYS = 14;

/** A reminder is still worth sending this long after its time (a late cron run). */
export const REMINDER_GOOD_FOR_MS = 2 * 60 * 60 * 1000;

export interface HeatCheckReminder {
  /** Stable for the group and the slot, so a second run sends nothing. */
  readonly key: string;
  /** The slot, on the farm's wall clock. */
  readonly at: Date;
  readonly title: string;
  readonly body: string;
}

type ReminderFacts = GroupFacts<
  Pick<Animal, "id" | "tagNumber" | "name" | "status" | "ownership" | "ownerId">
>;

/**
 * When the Lutalyse went in: the first time it was marked given for the group.
 * Undefined until then; nothing is assumed from the protocol's day.
 */
export function lutalyseGiven(facts: ReminderFacts): Date | undefined {
  return lutalyseGivenAt(facts);
}

/**
 * Every heat-check slot, up to the backstop, earliest first. Checking starts
 * the first morning two days after the shot day (shot Wednesday, first check
 * Friday 7 AM).
 */
export function heatCheckSlots(shot: Date): Date[] {
  const start = new Date(
    shot.getFullYear(),
    shot.getMonth(),
    shot.getDate() + HEAT_CHECK_DAYS_AFTER_SHOT,
  );
  return heatCheckSlotsFrom(start);
}

/** The same slots from a first morning, up to the backstop after the shot day. */
export function heatCheckSlotsFrom(start: Date): Date[] {
  const slots: Date[] = [];
  const last = HEAT_WATCH_MAX_DAYS - HEAT_CHECK_DAYS_AFTER_SHOT;
  for (let offset = 0; offset <= last; offset += 1) {
    for (const hour of HEAT_CHECK_HOURS) {
      slots.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset, hour));
    }
  }
  return slots;
}

/**
 * The reminder due now for this group, if any: the latest slot that has come
 * and is under two hours old, while at least one cow on the place is still
 * to be bred.
 *
 * The text names no cow and no customer. It goes through Hive's phone
 * notifications, and a lock screen is read by whoever is nearby.
 */
export function heatCheckDue(
  group: Pick<BreedingGroup, "id" | "name" | "closedOn">,
  facts: ReminderFacts,
  wallNow: Date,
): HeatCheckReminder | undefined {
  if (group.closedOn !== undefined) return undefined;
  // Each cow has her own first morning: two days after the farm's shot, or,
  // when her owner did the Lutalyse at home, the day she arrives. Nothing is
  // sent before the earliest of them.
  const starts = groupCattle(facts)
    .map((cow) => heatWatchStartFor(facts, cow.id))
    .filter((start): start is Date => start !== undefined);
  if (starts.length === 0) return undefined;
  const first = new Date(Math.min(...starts.map((start) => start.getTime())));
  const slot = heatCheckSlotsFrom(first)
    .filter(
      (candidate) =>
        candidate.getTime() <= wallNow.getTime() &&
        wallNow.getTime() - candidate.getTime() < REMINDER_GOOD_FOR_MS,
    )
    .at(-1);
  if (slot === undefined) return undefined;

  const open = groupCattle(facts).filter((cow) => {
    const start = heatWatchStartFor(facts, cow.id);
    return (
      start !== undefined &&
      start.getTime() <= slot.getTime() &&
      bredInGroup(facts, cow.id, facts.breedings) === undefined
    );
  });
  if (open.length === 0) return undefined;
  const hot = open.filter((cow) => liveHeat(facts, cow.id, wallNow) !== undefined).length;

  const day = daysBetween(first, slot) + HEAT_CHECK_DAYS_AFTER_SHOT;
  const left = `${open.length} ${open.length === 1 ? "cow" : "cows"} still to breed`;
  const heat = hot === 0 ? "" : `, ${hot} in heat now`;
  return {
    key: heatCheckKey(group.id, slot),
    at: slot,
    title: "Time to heat check",
    body: `${group.name}: ${left}${heat}. Day ${day} after Lutalyse. Log what you see on the Heats tab.`,
  };
}

/** `heatcheck-<group>-2026-12-10T18`: one per group per slot. */
export function heatCheckKey(groupId: Ulid, slot: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `heatcheck-${groupId}-${slot.getFullYear()}-${pad(slot.getMonth() + 1)}-${pad(
    slot.getDate(),
  )}T${pad(slot.getHours())}`;
}
