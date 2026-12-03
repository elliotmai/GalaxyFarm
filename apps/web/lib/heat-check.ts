import type { Animal, Ulid } from "@galaxy-farm/core";
import {
  bredInGroup,
  carrying,
  daysBetween,
  groupCattle,
  groupDay,
  liveHeat,
  STEP_DAYS,
  type BreedingGroup,
  type GroupFacts,
} from "@galaxy-farm/module-cattle";

/**
 * Heat-check reminders after the Lutalyse shot (Eli, 2026-12-03: "add
 * notifications to me to remember to heat check regularly after Lutalyse is
 * given").
 *
 * With the CIDR pulled and Lutalyse given, cows come into heat about 48 to 72
 * hours later, a few as early as 36 and some as late as 96. So the watch runs
 * from 30 hours after the shot to 108 hours after, and inside it the phone is
 * nudged at the farm's three heat-check times: 7 AM, noon and 6 PM. That is
 * three or four days, about ten reminders, and it stops early once every cow
 * in the group is bred.
 *
 * Everything here is on the farm's wall clock (see `farm-time.ts`): the caller
 * hands in `wallNow` and gets wall-clock slot times back.
 */

/** The farm's heat-check times, as hours on its own clock. */
export const HEAT_CHECK_HOURS = [7, 12, 18] as const;

/** When the watch opens and closes, counted from the shot. */
export const HEAT_WATCH_FROM_MS = 30 * 60 * 60 * 1000;
export const HEAT_WATCH_TO_MS = 108 * 60 * 60 * 1000;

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
 * When the Lutalyse went in: the first time it was logged for the group, or,
 * when nobody logged it (or the owners gave it at home), noon on the
 * protocol's Lutalyse day.
 */
export function lutalyseGiven(facts: ReminderFacts): Date {
  const logged = facts.steps
    .filter((log) => log.groupId === facts.group.id && log.step === "lutalyse")
    .map((log) => log.doneAt)
    .sort((a, b) => a.getTime() - b.getTime())[0];
  return logged ?? groupDay(facts.group, STEP_DAYS.lutalyse);
}

/** Every heat-check slot in the watch after the shot, earliest first. */
export function heatCheckSlots(shot: Date): Date[] {
  const from = shot.getTime() + HEAT_WATCH_FROM_MS;
  const to = shot.getTime() + HEAT_WATCH_TO_MS;
  const slots: Date[] = [];
  for (let offset = 0; offset <= 6; offset += 1) {
    for (const hour of HEAT_CHECK_HOURS) {
      const slot = new Date(shot.getFullYear(), shot.getMonth(), shot.getDate() + offset, hour);
      if (slot.getTime() >= from && slot.getTime() <= to) slots.push(slot);
    }
  }
  return slots;
}

/**
 * The reminder due now for this group, if any: the latest slot that has come
 * and is under two hours old, while at least one cow is still to be bred.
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
  const shot = lutalyseGiven(facts);
  const slot = heatCheckSlots(shot)
    .filter(
      (candidate) =>
        candidate.getTime() <= wallNow.getTime() &&
        wallNow.getTime() - candidate.getTime() < REMINDER_GOOD_FOR_MS,
    )
    .at(-1);
  if (slot === undefined) return undefined;

  const open = groupCattle(facts).filter(
    (cow) => !carrying(facts, cow.id) && bredInGroup(facts, cow.id, facts.breedings) === undefined,
  );
  if (open.length === 0) return undefined;
  const hot = open.filter((cow) => liveHeat(facts, cow.id, wallNow) !== undefined).length;

  const day = daysBetween(shot, slot);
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
