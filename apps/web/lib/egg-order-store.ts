import { and, desc, eq, gte, isNull } from "drizzle-orm";

import { encodeUlid, type Ulid } from "@galaxy-farm/core";
import { eggOrders, eggSettings, type Database } from "@galaxy-farm/infra-db";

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
    priceCents: row.priceCents,
    ...(row.filledAt === null ? {} : { filledAt: row.filledAt }),
    ...(row.phone === null ? {} : { phone: row.phone }),
    ...(row.dispositionId === null ? {} : { dispositionId: row.dispositionId }),
    createdAt: row.createdAt,
  };
}

/** The farm's price per half dozen in cents. 0 when none is set. */
export async function eggPriceCents(propertyId: Ulid, db: Database = database()): Promise<number> {
  const [row] = await db
    .select({ priceCents: eggSettings.priceCents })
    .from(eggSettings)
    .where(eq(eggSettings.propertyId, propertyId))
    .limit(1);
  return row?.priceCents ?? 0;
}

/** The price a stranger sees on the public page: 0 when none, or when the farm is not set up. */
export async function publicEggPriceCents(db: Database = database()): Promise<number> {
  const propertyId = await farmPropertyId(db);
  return propertyId === undefined ? 0 : eggPriceCents(propertyId, db);
}

export async function setEggPriceCents(
  propertyId: Ulid,
  priceCents: number,
  now: Date,
  db: Database = database(),
): Promise<void> {
  await db
    .insert(eggSettings)
    .values({ propertyId, priceCents, updatedAt: now })
    .onConflictDoUpdate({ target: eggSettings.propertyId, set: { priceCents, updatedAt: now } });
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
  // A stranger on the public page must leave a number so the farm can text.
  if (source === "web" && (input.phone ?? "").trim() === "") {
    return { ok: false, reason: "invalid", error: "Give a phone number so we can text you." };
  }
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

  // A web order always takes the farm's current price (the browser never sends
  // one). One typed in by hand may set its own, and starts at the farm's price.
  const priceCents =
    source === "manual" && input.priceCents !== undefined
      ? input.priceCents
      : await eggPriceCents(propertyId, db);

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
      phone: input.phone?.trim() || null,
      comments: input.comments?.trim() || null,
      source,
      status: "new",
      priceCents,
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
      phone: input.phone?.trim() || null,
      comments: input.comments?.trim() || null,
      ...(input.priceCents === undefined ? {} : { priceCents: input.priceCents }),
    })
    .where(and(eq(eggOrders.id, id), eq(eggOrders.propertyId, propertyId)))
    .returning({ id: eggOrders.id });
  return rows.length === 0 ? { ok: false, error: "That order is gone." } : { ok: true };
}

/**
 * Mark an order filled, put it back to "to fill", or cancel it. A filled order
 * remembers the egg entry that took its eggs out of the basket; leaving
 * "filled" forgets it. Returns the entry that was let go (so the caller can
 * take it back out of the egg log), or `false` when the order is gone.
 */
export async function setEggOrderStatus(
  propertyId: Ulid,
  id: string,
  status: EggOrderStatus,
  now: Date,
  db: Database = database(),
  dispositionId?: string,
): Promise<false | { readonly released: string | undefined }> {
  const [before] = await db
    .select({ dispositionId: eggOrders.dispositionId })
    .from(eggOrders)
    .where(and(eq(eggOrders.id, id), eq(eggOrders.propertyId, propertyId)))
    .limit(1);
  if (before === undefined) return false;
  const keep = status === "filled" ? (dispositionId ?? null) : null;
  await db
    .update(eggOrders)
    .set({
      updatedAt: now,
      status,
      filledAt: status === "filled" ? now : null,
      dispositionId: keep,
    })
    .where(and(eq(eggOrders.id, id), eq(eggOrders.propertyId, propertyId)));
  const old = before.dispositionId ?? undefined;
  return { released: old !== undefined && old !== keep ? old : undefined };
}
