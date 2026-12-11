/**
 * An owner's color, for the band on a customer's ear tag (look K3).
 *
 * A contact has no color on file, so one is worked out from the owner's id:
 * the same owner gets the same color every day. Owners whose cattle are here
 * together are kept apart while there are colors to go round, the earliest
 * owner on file keeping theirs. The band always carries the owner's name too,
 * so the color is the quick read and never the only one.
 *
 * The colors are dark enough for white lettering and keep away from the red
 * that means a withdrawal and the navy that means something is due.
 */

export interface OwnerSwatch {
  readonly bg: string;
  readonly ink: string;
}

const INK = "#FFFFFF";

export const OWNER_SWATCHES: readonly OwnerSwatch[] = [
  { bg: "#0F6B6B", ink: INK }, // teal
  { bg: "#6B2D6B", ink: INK }, // plum
  { bg: "#2F6B3A", ink: INK }, // forest
  { bg: "#4A5568", ink: INK }, // slate
  { bg: "#5A3E9C", ink: INK }, // violet
  { bg: "#9C2A6E", ink: INK }, // magenta
  { bg: "#6B4A2F", ink: INK }, // leather
  { bg: "#3A3A3A", ink: INK }, // charcoal
];

function slotOf(ownerId: string): number {
  let sum = 0;
  for (let index = 0; index < ownerId.length; index += 1) {
    sum = (sum * 31 + ownerId.charCodeAt(index)) >>> 0;
  }
  return sum % OWNER_SWATCHES.length;
}

/** For a cow whose owner is not on file. */
export const UNKNOWN_OWNER: OwnerSwatch = { bg: "#4A5568", ink: INK };

/** One owner's color on their own, when nobody else's cattle are being drawn beside theirs. */
export function ownerSwatch(ownerId: string): OwnerSwatch {
  return OWNER_SWATCHES[slotOf(ownerId)] as OwnerSwatch;
}

/** A color for each owner given. Past eight owners at once, colors repeat. */
export function ownerSwatches(ownerIds: Iterable<string>): Map<string, OwnerSwatch> {
  const count = OWNER_SWATCHES.length;
  const taken = new Set<number>();
  const colors = new Map<string, OwnerSwatch>();
  for (const ownerId of [...new Set(ownerIds)].sort()) {
    let slot = slotOf(ownerId);
    for (let tries = 0; taken.has(slot) && tries < count; tries += 1) slot = (slot + 1) % count;
    taken.add(slot);
    colors.set(ownerId, OWNER_SWATCHES[slot] as OwnerSwatch);
  }
  return colors;
}
