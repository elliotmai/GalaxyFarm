/**
 * Bounds a kiosk write is checked against, shared by the screen that offers
 * the input and the server that refuses anything outside it.
 */

/** More than any coop lays in a day: a slip, not a basket. */
export const MAX_KIOSK_EGG_COUNT = 500;

/** How far back a tap kept with no signal may say it was made. */
export const KEPT_TAP_MAX_AGE_MS = 7 * 24 * 3600_000;

/**
 * When a tap was made: the time the screen gives for one it kept with no
 * signal and sent later, or `now` for everything else.
 *
 * The time is the screen's word, so it is bounded. A time ahead of the
 * server's clock, older than a week, or not a time at all reads as now.
 */
export function tapTime(said: string | undefined, now: Date): Date {
  if (typeof said !== "string") return now;
  const at = new Date(said);
  const age = now.getTime() - at.getTime();
  return Number.isNaN(age) || age <= 0 || age > KEPT_TAP_MAX_AGE_MS ? now : at;
}

/**
 * A kept tap older than the bound: one that changes where something is now
 * (a move) is refused, since it can no longer be placed in time.
 */
export function tooOldToSend(said: string | undefined, now: Date): boolean {
  if (typeof said !== "string") return false;
  return now.getTime() - new Date(said).getTime() > KEPT_TAP_MAX_AGE_MS;
}
