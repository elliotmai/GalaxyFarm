import { z } from "zod";

import { baseRecordSchema, ulidSchema, type BaseRecord, type Ulid } from "@galaxy-farm/core";

/**
 * A semen order (Eli, 2026-12-05).
 *
 * Semen is bought from a vendor (Genesource) for the farm's own tank and for
 * customers, in one shipment. Every straw has its own price from the vendor,
 * and the shipping for the whole box is split across every straw in it. The
 * owner is billed for the semen itself, a share of the shipping and, later, a
 * flat storage rate. This record is what that bill is built from, so a straw
 * is never billed twice and never forgotten.
 */

export interface SemenOrderLine {
  /** Whose straws these are. Blank: the farm's own. */
  readonly ownerContactId?: Ulid | undefined;
  readonly sireName: string;
  readonly straws: number;
  /** The vendor's price for one straw, in cents. */
  readonly pricePerStrawCents: number;
  /** The tank row these straws were added to. */
  readonly semenInventoryId?: Ulid | undefined;
  /**
   * Where it was billed, when it has been: a QuickBooks invoice number, or the
   * invoice draft's id. Billed lines never appear on a new draft.
   */
  readonly billedOn?: string | undefined;
}

export interface SemenOrder extends BaseRecord {
  readonly orderedOn: Date;
  readonly vendor: string;
  /** What the vendor charged to ship the whole order, in cents. */
  readonly shippingCents: number;
  readonly lines: readonly SemenOrderLine[];
  readonly notes?: string | undefined;
}

export const semenOrderLineSchema = z.object({
  ownerContactId: ulidSchema.optional(),
  sireName: z.string().trim().min(1, "Name the bull").max(160),
  straws: z.number().int().min(1, "At least one straw").max(500),
  pricePerStrawCents: z.number().int().min(0),
  semenInventoryId: ulidSchema.optional(),
  billedOn: z.string().max(120).optional(),
});

export const semenOrderSchema = baseRecordSchema.extend({
  orderedOn: z.coerce.date(),
  vendor: z.string().trim().min(1, "Name the vendor").max(120),
  shippingCents: z.number().int().min(0),
  lines: z.array(semenOrderLineSchema).min(1, "Add at least one bull"),
  notes: z.string().max(5000).optional(),
}) as unknown as z.ZodType<SemenOrder>;

export function orderStraws(order: Pick<SemenOrder, "lines">): number {
  return order.lines.reduce((total, line) => total + line.straws, 0);
}

/**
 * Each line's share of the shipping, in cents, in line order.
 *
 * The total is split by straw, so two straws pay twice what one pays, and the
 * farm's own straws carry their share too. Whole cents cannot always split
 * evenly, so the leftover cents go to the lines with the largest remainders,
 * and the shares always add back up to exactly what the vendor charged.
 */
export function shippingShares(order: Pick<SemenOrder, "lines" | "shippingCents">): number[] {
  const total = orderStraws(order);
  if (total === 0) return order.lines.map(() => 0);

  const exact = order.lines.map((line) => (order.shippingCents * line.straws) / total);
  const shares = exact.map((value) => Math.floor(value));
  let leftover = order.shippingCents - shares.reduce((sum, share) => sum + share, 0);

  const byRemainder = exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);

  for (const { index } of byRemainder) {
    if (leftover <= 0) break;
    shares[index] = (shares[index] ?? 0) + 1;
    leftover -= 1;
  }
  return shares;
}

export interface OrderedStraws {
  readonly orderId: Ulid;
  readonly lineIndex: number;
  readonly orderedOn: Date;
  readonly vendor: string;
  readonly sireName: string;
  readonly straws: number;
  readonly pricePerStrawCents: number;
  readonly shippingShareCents: number;
}

/** An owner's straws that nobody has billed yet, across every order. */
export function unbilledStraws(
  orders: readonly Pick<
    SemenOrder,
    "id" | "orderedOn" | "vendor" | "shippingCents" | "lines" | "deletedAt"
  >[],
  ownerContactId: Ulid,
): OrderedStraws[] {
  const out: OrderedStraws[] = [];
  for (const order of orders) {
    if (order.deletedAt !== undefined) continue;
    const shares = shippingShares(order);
    order.lines.forEach((line, lineIndex) => {
      if (line.ownerContactId !== ownerContactId || line.billedOn !== undefined) return;
      out.push({
        orderId: order.id,
        lineIndex,
        orderedOn: order.orderedOn,
        vendor: order.vendor,
        sireName: line.sireName,
        straws: line.straws,
        pricePerStrawCents: line.pricePerStrawCents,
        shippingShareCents: shares[lineIndex] ?? 0,
      });
    });
  }
  return out.sort((a, b) => a.orderedOn.getTime() - b.orderedOn.getTime());
}
