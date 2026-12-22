import type { EggOrder } from "@/lib/egg-orders";
import { orderTotalCents } from "@/lib/egg-orders";

/** Pure numbers for the Eggs business page. No database, no clock reads. */

export interface EggCustomer {
  readonly key: string;
  readonly name: string;
  readonly city: string;
  readonly phone?: string | undefined;
  /** Half dozens in orders that were filled. */
  readonly halfDozens: number;
  readonly cents: number;
  readonly orders: number;
  readonly last: Date;
}

/** Who has ordered: one row per name (and phone when given), newest first. */
export function eggCustomers(orders: readonly EggOrder[]): EggCustomer[] {
  const byKey = new Map<string, EggCustomer>();
  for (const order of orders) {
    if (order.status === "cancelled") continue;
    const phone = order.phone?.replace(/\D/g, "") ?? "";
    const key = `${order.name.trim().toLowerCase()}|${phone}`;
    const filled = order.status === "filled";
    const before = byKey.get(key);
    byKey.set(key, {
      key,
      name: before?.name ?? order.name,
      city: before?.city ?? order.city,
      phone: before?.phone ?? order.phone,
      halfDozens: (before?.halfDozens ?? 0) + (filled ? order.halfDozens : 0),
      cents:
        (before?.cents ?? 0) + (filled ? orderTotalCents(order.halfDozens, order.priceCents) : 0),
      orders: (before?.orders ?? 0) + 1,
      last: before !== undefined && before.last > order.createdAt ? before.last : order.createdAt,
    });
  }
  return [...byKey.values()].sort((a, b) => b.last.getTime() - a.last.getTime());
}

export interface EggWeek {
  /** Monday of the week, local. */
  readonly start: Date;
  readonly sold: number;
  readonly cents: number;
  readonly gone: number;
}

/** Monday 00:00 local for a date. */
export function weekStart(date: Date): Date {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return day;
}

/**
 * Eggs out of the basket, by week, newest first. `sold` is eggs sold, `gone`
 * is eggs given away or used (everything that is not a sale).
 */
export function eggWeeks(
  entries: readonly {
    readonly disposedOn: Date;
    readonly quantity: number;
    readonly kind: string;
    readonly price?: { readonly cents: number } | undefined;
  }[],
  weeks = 8,
): EggWeek[] {
  const map = new Map<number, { start: Date; sold: number; cents: number; gone: number }>();
  for (const entry of entries) {
    const start = weekStart(new Date(entry.disposedOn));
    const row = map.get(start.getTime()) ?? { start, sold: 0, cents: 0, gone: 0 };
    if (entry.kind === "sold") {
      row.sold += entry.quantity;
      row.cents += entry.price?.cents ?? 0;
    } else {
      row.gone += entry.quantity;
    }
    map.set(start.getTime(), row);
  }
  return [...map.values()].sort((a, b) => b.start.getTime() - a.start.getTime()).slice(0, weeks);
}
