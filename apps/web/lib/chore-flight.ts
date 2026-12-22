/**
 * A ticked job, seen landing on its pen.
 *
 * The list announces the tick and any plan on the same screen listens: a check
 * flies from the tick to the place and the place rings once. Pure picture. It
 * names no record, so a screen with no plan simply ignores it.
 */
export const CHORE_FLIGHT = "gf:chore-flight";

export interface ChoreFlight {
  readonly zoneId: string;
  /** Where the tick is on the screen, when it was ticked. */
  readonly from: { readonly x: number; readonly y: number };
}

export function launchCheck(tick: Element, zoneId: string | undefined): void {
  if (zoneId === undefined || typeof window === "undefined") return;
  const box = tick.getBoundingClientRect();
  const detail: ChoreFlight = {
    zoneId,
    from: { x: box.left + box.width / 2, y: box.top + box.height / 2 },
  };
  window.dispatchEvent(new CustomEvent<ChoreFlight>(CHORE_FLIGHT, { detail }));
}

/** Points along a gentle arc, so the check travels in a curve and not a line. */
export function arc(
  from: { x: number; y: number },
  to: { x: number; y: number },
  steps = 14,
): { x: number; y: number }[] {
  const lift = Math.max(40, Math.abs(to.x - from.x) * 0.25 + Math.abs(to.y - from.y) * 0.2);
  const mid = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - lift };
  return Array.from({ length: steps + 1 }, (_, index) => {
    const t = index / steps;
    const u = 1 - t;
    return {
      x: u * u * from.x + 2 * u * t * mid.x + t * t * to.x,
      y: u * u * from.y + 2 * u * t * mid.y + t * t * to.y,
    };
  });
}
