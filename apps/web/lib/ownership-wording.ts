import type { OwnershipChange, Ulid } from "@galaxy-farm/core";

/**
 * How a change of owner reads in her history (Eli, 2026-12-09).
 *
 * A move from one owner's herd to another's is a transfer, not a sale: the
 * stored reason on those rows is `sold` (the Move form has always defaulted to
 * it), but the words must say what happened. The stored reason and ids stay
 * as they are; only the wording changes here.
 *
 * A real sale of one of our cows also writes a `sold` change, from our herd
 * (no `fromOwnerId`) to the buyer, and it has a matching sale record. That is
 * the only `sold` row that still reads as a sale.
 */

export interface SaleSpot {
  readonly animalId: Ulid;
  readonly counterpartyId?: Ulid | undefined;
  readonly date: Date;
}

/** Whether this change is the one a sale wrote: from our herd, to the buyer, same day. */
export function isSaleChange(move: OwnershipChange, sales: readonly SaleSpot[]): boolean {
  return (
    move.reason === "sold" &&
    move.fromOwnerId === undefined &&
    move.toOwnerId !== undefined &&
    sales.some(
      (sale) =>
        sale.animalId === move.animalId &&
        sale.counterpartyId === move.toOwnerId &&
        new Date(sale.date).getTime() === new Date(move.changedOn).getTime(),
    )
  );
}

/** The words after the date on one line of a cow's history. */
export function ownershipChangeWording(
  move: OwnershipChange,
  ownerName: (id: Ulid | undefined) => string,
  sales: readonly SaleSpot[] = [],
): string {
  if (move.toOwnerId === undefined) {
    return move.fromOwnerId === undefined
      ? "Back in our herd"
      : `Back in our herd from ${ownerName(move.fromOwnerId)}`;
  }
  const to = ownerName(move.toOwnerId);
  if (isSaleChange(move, sales)) return `Sold to ${to}`;
  if (move.reason === "corrected") return `Was in the wrong herd, now with ${to}`;
  if (move.reason === "gifted") return `Gifted to ${to}`;
  const from = move.fromOwnerId === undefined ? "" : ` (from ${ownerName(move.fromOwnerId)})`;
  return `Transferred to ${to}${from}`;
}
