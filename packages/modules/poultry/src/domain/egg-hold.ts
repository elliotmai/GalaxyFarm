import {
  addCalendarDays,
  endOfDay,
  projectedId,
  startOfDay,
  withdrawalClearDay,
  type CalendarEntry,
  type FeedingPlan,
  type Ulid,
} from "@galaxy-farm/core";

import type { EggLog } from "./eggs.js";
import type { Flock } from "./flock.js";

/**
 * When a flock's eggs are held (POULTRY-R12, POULTRY-R28; X-R11).
 *
 * Two things hold them. A medicine given to the flock holds them for the days
 * its label names, counted as calendar days from the day it was given: the
 * same rule that holds a steer from the packer. A medicated feed holds them
 * for as long as a feeding plan feeds it to the flock, and for the tag's days
 * after the plan is switched off; a tag that says "do not feed to laying
 * hens" holds them the whole time it is fed.
 *
 * Nothing here is stored. It is read off the flock's medicine list, the feeds
 * and the feeding plans, so correcting a date or switching a plan off moves
 * the hold the next time anybody looks.
 */

/** What the egg check needs to know of a feed. Any feed record carries it. */
export interface MedicatedFeed {
  readonly id: Ulid;
  readonly name: string;
  readonly medicated?: boolean | undefined;
  /** Days eggs are held after the last feeding, from the tag. */
  readonly eggWithdrawalDays?: number | undefined;
  /** The tag says not to feed it to hens laying eggs for people. */
  readonly notForLayers?: boolean | undefined;
}

type PlanForHold = Pick<FeedingPlan, "id" | "active" | "flockIds" | "lines" | "updatedAt"> & {
  readonly deletedAt?: Date | undefined;
};

export interface EggHold {
  readonly flockId: Ulid;
  readonly flockName: string;
  readonly source: "medicine" | "feed";
  /** The name on the bottle, or the feed. */
  readonly product: string;
  /**
   * The first day the eggs are clear. Undefined while a medicated feed is
   * still being fed: nobody knows the day until it stops.
   */
  readonly clearsOn?: Date | undefined;
  /** The feed's tag says not for laying hens. */
  readonly notForLayers: boolean;
}

/** Does this feed hold eggs at all? Medicated, with days or the layer warning. */
export function holdsEggs(feed: MedicatedFeed): boolean {
  return (
    feed.medicated === true && (feed.eggWithdrawalDays !== undefined || feed.notForLayers === true)
  );
}

/** Later of two holds: one with no end outlasts any date. */
function outlasts(a: EggHold, b: EggHold | undefined): boolean {
  if (b === undefined) return true;
  if (a.clearsOn === undefined) return b.clearsOn !== undefined;
  return b.clearsOn !== undefined && a.clearsOn > b.clearsOn;
}

/**
 * The hold on one flock's eggs on a day, or undefined when they are clear.
 *
 * One hold per flock, the one that ends last: two medicines a week apart clear
 * on the later day, and saying the earlier would clear eggs that are not.
 */
export function eggHoldOn(
  flock: Pick<Flock, "id" | "name" | "medicines">,
  feeds: readonly MedicatedFeed[],
  plans: readonly PlanForHold[],
  on: Date,
): EggHold | undefined {
  const day = startOfDay(on);
  let hold: EggHold | undefined;
  const consider = (next: EggHold) => {
    if (outlasts(next, hold)) hold = next;
  };

  for (const medicine of flock.medicines ?? []) {
    if (medicine.eggWithdrawalDays === undefined) continue;
    if (startOfDay(medicine.givenOn) > day) continue;
    const clearsOn = withdrawalClearDay(medicine.givenOn, medicine.eggWithdrawalDays);
    if (clearsOn <= day) continue;
    consider({
      flockId: flock.id,
      flockName: flock.name,
      source: "medicine",
      product: medicine.product,
      clearsOn,
      notForLayers: false,
    });
  }

  const byId = new Map(feeds.map((feed) => [feed.id, feed]));
  for (const plan of plans) {
    if (plan.deletedAt !== undefined || !(plan.flockIds ?? []).includes(flock.id)) continue;
    for (const line of plan.lines) {
      const feed = byId.get(line.feedTypeId);
      if (feed === undefined || !holdsEggs(feed)) continue;
      const base = {
        flockId: flock.id,
        flockName: flock.name,
        source: "feed" as const,
        product: feed.name,
        notForLayers: feed.notForLayers === true,
      };
      if (plan.active) {
        consider({ ...base, clearsOn: undefined });
        continue;
      }
      // shortcut: a plan carries no "stopped on" day, so the day it was last
      // changed stands in for the last feeding. Switching the plan off is
      // exact; taking the feed off a plan that stays on ends the hold at once.
      // Give plans a stop date if medicated feed becomes routine.
      if (feed.eggWithdrawalDays === undefined) continue;
      const clearsOn = withdrawalClearDay(plan.updatedAt, feed.eggWithdrawalDays);
      if (clearsOn > day) consider({ ...base, clearsOn });
    }
  }

  return hold;
}

/** How far back a collection still says "this flock is laying". */
export const LAYING_WINDOW_DAYS = 30;

/**
 * The holds that matter to eggs leaving the place on a day.
 *
 * Every flock held by a medicine counts: somebody wrote down that it was
 * given, and a basket logged under the wrong flock must not hide that. A flock
 * held only by its feed counts unless the collections say its eggs are not in
 * the basket: when every collection of the last thirty days names its flock
 * and none names this one, it is not laying (pullets on medicated starter
 * beside the hens), and its hold is not put in front of somebody selling the
 * hens' eggs. Any doubt, a collection with no flock on it or none at all,
 * keeps the hold in.
 */
export function eggHoldsOn(input: {
  readonly flocks: readonly (Pick<Flock, "id" | "name" | "medicines" | "active"> & {
    readonly deletedAt?: Date | undefined;
  })[];
  readonly feeds: readonly MedicatedFeed[];
  readonly plans: readonly PlanForHold[];
  readonly logs: readonly (Pick<EggLog, "flockId" | "collectedOn" | "total"> & {
    readonly deletedAt?: Date | undefined;
  })[];
  readonly on: Date;
}): EggHold[] {
  const to = endOfDay(input.on);
  const from = startOfDay(addCalendarDays(to, -LAYING_WINDOW_DAYS));
  const recent = input.logs.filter(
    (log) =>
      log.deletedAt === undefined &&
      log.total > 0 &&
      log.collectedOn >= from &&
      log.collectedOn <= to,
  );
  const everyoneNamed = recent.length > 0 && recent.every((log) => log.flockId !== undefined);
  const laying = new Set(recent.map((log) => log.flockId));

  const holds: EggHold[] = [];
  for (const flock of input.flocks) {
    if (flock.deletedAt !== undefined || !flock.active) continue;
    let hold = eggHoldOn(flock, input.feeds, input.plans, input.on);
    if (hold?.source === "feed" && everyoneNamed && !laying.has(flock.id)) {
      // Its feed does not count, but a medicine the feed outlasted still does.
      hold = eggHoldOn(flock, [], [], input.on);
    }
    if (hold !== undefined) holds.push(hold);
  }
  // The one with no end first, then the longest.
  return holds.sort((a, b) =>
    a.clearsOn === undefined
      ? b.clearsOn === undefined
        ? 0
        : -1
      : b.clearsOn === undefined
        ? 1
        : b.clearsOn.getTime() - a.clearsOn.getTime(),
  );
}

/** How long after a hold ends its eggs may still be in the basket. */
export const HELD_EGGS_LINGER_DAYS = 14;

/**
 * Holds that ended in the last fortnight, for flocks that are clear on the day.
 *
 * The egg check is judged on the day the eggs leave, and nobody records the
 * day each egg was laid: eggs laid on the last held day can be sold the day
 * after with nothing said. So the form names the hold that has just ended,
 * as a note and not a stop, for as long as those eggs are likely still about.
 */
export function eggHoldsJustEnded(input: Parameters<typeof eggHoldsOn>[0]): EggHold[] {
  const heldNow = new Set(eggHoldsOn(input).map((hold) => hold.flockId));
  const day = startOfDay(input.on);
  const ended = new Map<Ulid, EggHold>();
  for (let back = 1; back <= HELD_EGGS_LINGER_DAYS; back += 1) {
    for (const hold of eggHoldsOn({ ...input, on: addCalendarDays(input.on, -back) })) {
      // Nearest day first, so the one kept is the hold that ended last. Only
      // one that is over by the day: the thirty-day window moves with the
      // day asked about, and a hold it drops today has not "ended".
      if (hold.clearsOn === undefined || hold.clearsOn > day) continue;
      if (heldNow.has(hold.flockId) || ended.has(hold.flockId)) continue;
      ended.set(hold.flockId, hold);
    }
  }
  return [...ended.values()];
}

/**
 * The day each hold ends, as calendar rows (X-R11: one rule, one calendar).
 *
 * One row per medicine whose label holds the eggs, and one for a medicated
 * feed that has stopped. They are the cattle withdrawal's kind, so Today and
 * the notices count down to them the same way. A feed still being fed has no
 * row: it has no day yet.
 */
export function eggClearEntries(input: {
  readonly flocks: readonly (Pick<Flock, "id" | "name" | "medicines" | "active"> & {
    readonly deletedAt?: Date | undefined;
  })[];
  readonly feeds: readonly MedicatedFeed[];
  readonly plans: readonly PlanForHold[];
  readonly now: Date;
}): CalendarEntry[] {
  const entries: CalendarEntry[] = [];
  for (const flock of input.flocks) {
    if (flock.deletedAt !== undefined || !flock.active) continue;
    const row = (key: string, product: string, detail: string, at: Date): CalendarEntry => ({
      id: `${projectedId("withdrawal_end", "flocks", flock.id)}:${key}`,
      kind: "withdrawal_end",
      module: "poultry",
      title: `${flock.name}: eggs clear of ${product}`,
      detail,
      at,
      allDay: true,
      source: { entity: "flocks", id: flock.id },
    });
    for (const medicine of flock.medicines ?? []) {
      const days = medicine.eggWithdrawalDays;
      if (days === undefined || days === 0) continue;
      entries.push(
        row(
          medicine.id,
          medicine.product,
          `${days} day egg withdrawal`,
          // Midday, as the day it was given is stored, so the row sits on the
          // same day whichever timezone reads it.
          addCalendarDays(medicine.givenOn, days),
        ),
      );
    }
    // The feed on its own: a medicine that ends later must not hide its day.
    const hold = eggHoldOn({ ...flock, medicines: [] }, input.feeds, input.plans, input.now);
    if (hold?.source === "feed" && hold.clearsOn !== undefined) {
      const at = new Date(hold.clearsOn);
      at.setHours(12, 0, 0, 0);
      entries.push(row("feed", hold.product, "Medicated feed, no longer fed", at));
    }
  }
  return entries;
}

function day(value: Date): string {
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** "Held until Dec 20, 2026" or "Held while Medicated starter is fed". */
export function eggHoldUntil(hold: EggHold): string {
  return hold.clearsOn === undefined
    ? `held while ${hold.product} is fed`
    : `held until ${day(hold.clearsOn)}`;
}

/** One hold in words, the same on the flock, the eggs screen and the calendar. */
export function eggHoldLine(hold: EggHold): string {
  const why =
    hold.source === "medicine"
      ? hold.product
      : hold.notForLayers
        ? `${hold.product}, a medicated feed not for laying hens`
        : `${hold.product}, a medicated feed`;
  return hold.clearsOn === undefined
    ? `${hold.flockName}: held while it is fed. ${why}`
    : `${hold.flockName}: held until ${day(hold.clearsOn)}. ${why}`;
}
