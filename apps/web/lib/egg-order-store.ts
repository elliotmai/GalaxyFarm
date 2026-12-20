import { and, desc, eq, gte, isNull } from "drizzle-orm";

import { encodeUlid, type Ulid } from "@galaxy-farm/core";
import { eggOrders, type Database } from "@galaxy-farm/infra-db";

import { database } from "@/lib/credential-store";
import {
  EGG_ORDER_STATUSES,
  dozensLabel,
  eggOrderProblem,
  type EggOrder,
  type EggOrderInput,
  type EggOrderSource,
  type EggOrderStatus,
} from "@/lib/egg-orders";
import { tellTheFarm } from "@/lib/farm-notice";
import { farmPropertyId } from "@/lib/portal-store";

export * from "@/lib/egg-orders";

/**
 * Egg orders, read and written here on the server only. The public page at
 * `/eggs` and the farm's own list both come through this file.
 */

/** Public orders the farm takes in an hour before it asks people to come back. */
export const PUBLIC_ORDERS_PER_HOUR = 30;

function fromRow(row: typeof eggOrders.$inferSelect): EggOrder {
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    halfDozens: row.halfDozens,
    ...(row.comments === null ? {} : { comments: row.comments }),
    source: row.source === "manual" ? "manual" : "web",
    status: (EGG_ORDER_STATUSES as readonly string[]).includes(row.status)
      ? (row.status as EggOrderStatus)
      : "new",
    ...(row.filledAt === null ? {} : { filledAt: row.filledAt }),
    createdAt: row.createdAt,
  };
}

export type PlaceResult =
  | { readonly ok: true; readonly order: EggOrder }
  | {
      readonly ok: false;
      readonly reason: "no_farm" | "busy" | "invalid";
      readonly error?: string;
    };

/**
 * Add an order. A web order tells the farm's owners and members; one the farm
 * types in does not, since they just did it.
 */
export async function placeEggOrder(
  input: EggOrderInput,
  source: EggOrderSource,
  now: Date,
  scope?: Ulid,
  db: Database = database(),
): Promise<PlaceResult> {
  const problem = eggOrderProblem(input);
  if (problem !== undefined) return { ok: false, reason: "invalid", error: problem };
  const propertyId = scope ?? (await farmPropertyId(db));
  if (propertyId === undefined) return { ok: false, reason: "no_farm" };

  if (source === "web") {
    const recent = await db
      .select({ id: eggOrders.id })
      .from(eggOrders)
      .where(
        and(
          eq(eggOrders.propertyId, propertyId),
          eq(eggOrders.source, "web"),
          gte(eggOrders.createdAt, new Date(now.getTime() - 3_600_000)),
        ),
      )
      .limit(PUBLIC_ORDERS_PER_HOUR);
    if (recent.length >= PUBLIC_ORDERS_PER_HOUR) return { ok: false, reason: "busy" };
  }

  const [row] = await db
    .insert(eggOrders)
    .values({
      id: encodeUlid(now.getTime()),
      propertyId,
      createdAt: now,
      updatedAt: now,
      name: input.name.trim(),
      city: input.city.trim(),
      halfDozens: input.halfDozens,
      comments: input.comments?.trim() || null,
      source,
      status: "new",
    })
    .returning();
  const order = fromRow(row!);

  if (source === "web") {
    const note = order.comments === undefined ? "" : ` "${order.comments.slice(0, 200)}"`;
    await tellTheFarm(
      propertyId,
      `Egg order: ${dozensLabel(order.halfDozens)} for ${order.name}`,
      `${order.name} in ${order.city} wants ${dozensLabel(order.halfDozens).toLowerCase()} of eggs.${note}`,
      now,
      db,
      { breeder: false },
    );
  }
  return { ok: true, order };
}

/** Every order, newest first. Cancelled ones stay so nothing vanishes. */
export async function listEggOrders(
  propertyId: Ulid,
  db: Database = database(),
): Promise<EggOrder[]> {
  const rows = await db
    .select()
    .from(eggOrders)
    .where(and(eq(eggOrders.propertyId, propertyId), isNull(eggOrders.deletedAt)))
    .orderBy(desc(eggOrders.createdAt))
    .limit(500);
  return rows.map(fromRow);
}

/** Change what an order says. */
export async function editEggOrder(
  propertyId: Ulid,
  id: string,
  input: EggOrderInput,
  now: Date,
  db: Database = database(),
): Promise<{ readonly ok: true } | { readonly ok: false; readonly error: string }> {
  const problem = eggOrderProblem(input);
  if (problem !== undefined) return { ok: false, error: problem };
  const rows = await db
    .update(eggOrders)
    .set({
      updatedAt: now,
      name: input.name.trim(),
      city: input.city.trim(),
      halfDozens: input.halfDozens,
      comments: input.comments?.trim() || null,
    })
    .where(and(eq(eggOrders.id, id), eq(eggOrders.propertyId, propertyId)))
    .returning({ id: eggOrders.id });
  return rows.length === 0 ? { ok: false, error: "That order is gone." } : { ok: true };
}

/** Mark an order filled, put it back to "to fill", or cancel it. */
export async function setEggOrderStatus(
  propertyId: Ulid,
  id: string,
  status: EggOrderStatus,
  now: Date,
  db: Database = database(),
): Promise<boolean> {
  const rows = await db
    .update(eggOrders)
    .set({ updatedAt: now, status, filledAt: status === "filled" ? now : null })
    .where(and(eq(eggOrders.id, id), eq(eggOrders.propertyId, propertyId)))
    .returning({ id: eggOrders.id });
  return rows.length > 0;
}
