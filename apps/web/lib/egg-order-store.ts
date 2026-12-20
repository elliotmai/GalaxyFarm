import { and, count, desc, eq, gt, isNull } from "drizzle-orm";

import { encodeUlid, type Ulid } from "@galaxy-farm/core";
import { eggOrders, type Database } from "@galaxy-farm/infra-db";

import { database } from "@/lib/credential-store";
import {
  EGG_ORDER_STATUSES,
  eggCountLabel,
  type EggOrder,
  type EggOrderInput,
  type EggOrderSource,
  type EggOrderStatus,
} from "@/lib/egg-orders";
import { ntfySend, ntfyTopic } from "@/lib/ntfy";
import { alertNotifier } from "@/lib/notifier";
import { farmPropertyId } from "@/lib/portal-store";
import { listUsers } from "@/lib/user-store";

export * from "@/lib/egg-orders";

/** The public page is open to anyone, so it is capped: this many an hour. */
export const PUBLIC_ORDERS_PER_HOUR = 30;

function fromRow(row: typeof eggOrders.$inferSelect): EggOrder {
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    halfDozens: row.halfDozens,
    ...(row.comments === null ? {} : { comments: row.comments }),
    source: row.source === "manual" ? "manual" : "public",
    status: (EGG_ORDER_STATUSES as readonly string[]).includes(row.status)
      ? (row.status as EggOrderStatus)
      : "open",
    createdAt: row.createdAt,
    ...(row.filledAt === null ? {} : { filledAt: row.filledAt }),
  };
}

/** Tell the owners (email, phone) a public order came in. Best effort. */
async function tellAboutOrder(
  propertyId: Ulid,
  order: EggOrder,
  now: Date,
  db: Database,
): Promise<void> {
  const subject = `New egg order: ${eggCountLabel(order.halfDozens)}`;
  const body = `${order.name} in ${order.city} ordered ${eggCountLabel(order.halfDozens)}.${
    order.comments === undefined ? "" : ` "${order.comments}"`
  } See it under Chickens, Orders.`;
  try {
    const send = alertNotifier(process.env, db);
    if (send !== undefined) {
      const recipients = (await listUsers(propertyId, now, db))
        .filter((managed) => managed.state === "active")
        .filter((managed) => managed.user.role === "owner" || managed.user.role === "member");
      for (const managed of recipients) {
        await send
          .send({ to: managed.user.email, subject, body, trigger: "new_booking_request" })
          .catch((error: unknown) => console.error("[eggs:notify]", error));
      }
    }
  } catch (error) {
    console.error("[eggs:notify]", error);
  }
  // ntfy is a public server, so the notice never names the customer.
  const topic = ntfyTopic("owner");
  if (topic !== undefined) {
    await ntfySend(topic, {
      title: "New egg order",
      body: `${eggCountLabel(order.halfDozens)}. Open Orders in GalaxyFarm.`,
      tags: ["egg"],
    });
  }
}

export type PlaceResult =
  | { readonly ok: true; readonly order: EggOrder }
  | { readonly ok: false; readonly reason: "no_farm" | "busy" };

/** An order from the public page: capped per hour, and the farm is told. */
export async function placePublicEggOrder(
  input: EggOrderInput,
  now: Date,
  db: Database = database(),
): Promise<PlaceResult> {
  const propertyId = await farmPropertyId(db);
  if (propertyId === undefined) return { ok: false, reason: "no_farm" };
  const [recent] = await db
    .select({ n: count() })
    .from(eggOrders)
    .where(
      and(
        eq(eggOrders.propertyId, propertyId),
        eq(eggOrders.source, "public"),
        gt(eggOrders.createdAt, new Date(now.getTime() - 60 * 60 * 1000)),
      ),
    );
  if ((recent?.n ?? 0) >= PUBLIC_ORDERS_PER_HOUR) return { ok: false, reason: "busy" };
  const order = await insertOrder(propertyId, input, "public", now, db);
  await tellAboutOrder(propertyId, order, now, db);
  return { ok: true, order };
}

async function insertOrder(
  propertyId: Ulid,
  input: EggOrderInput,
  source: EggOrderSource,
  now: Date,
  db: Database,
): Promise<EggOrder> {
  const [row] = await db
    .insert(eggOrders)
    .values({
      id: encodeUlid(now.getTime()),
      propertyId,
      createdAt: now,
      updatedAt: now,
      name: input.name,
      city: input.city,
      halfDozens: input.halfDozens,
      comments: input.comments?.trim() || null,
      source,
      status: "open",
    })
    .returning();
  return fromRow(row!);
}

/** An order the farm types in by hand. */
export function addManualEggOrder(
  propertyId: Ulid,
  input: EggOrderInput,
  now: Date,
  db: Database = database(),
): Promise<EggOrder> {
  return insertOrder(propertyId, input, "manual", now, db);
}

/** Every order, open first and newest first within each. */
export async function listEggOrders(
  propertyId: Ulid,
  db: Database = database(),
): Promise<EggOrder[]> {
  const rows = await db
    .select()
    .from(eggOrders)
    .where(and(eq(eggOrders.propertyId, propertyId), isNull(eggOrders.deletedAt)))
    .orderBy(desc(eggOrders.createdAt));
  const orders = rows.map(fromRow);
  return [
    ...orders.filter((o) => o.status === "open"),
    ...orders.filter((o) => o.status === "filled"),
  ];
}

export async function editEggOrder(
  propertyId: Ulid,
  id: string,
  input: EggOrderInput,
  now: Date,
  db: Database = database(),
): Promise<boolean> {
  const rows = await db
    .update(eggOrders)
    .set({
      name: input.name,
      city: input.city,
      halfDozens: input.halfDozens,
      comments: input.comments?.trim() || null,
      updatedAt: now,
    })
    .where(
      and(eq(eggOrders.propertyId, propertyId), eq(eggOrders.id, id), isNull(eggOrders.deletedAt)),
    )
    .returning({ id: eggOrders.id });
  return rows.length > 0;
}

export async function setEggOrderStatus(
  propertyId: Ulid,
  id: string,
  status: EggOrderStatus,
  now: Date,
  db: Database = database(),
): Promise<boolean> {
  const rows = await db
    .update(eggOrders)
    .set({ status, filledAt: status === "filled" ? now : null, updatedAt: now })
    .where(
      and(eq(eggOrders.propertyId, propertyId), eq(eggOrders.id, id), isNull(eggOrders.deletedAt)),
    )
    .returning({ id: eggOrders.id });
  return rows.length > 0;
}

/** Soft delete: the order goes to Trash's tombstone, never a hard DELETE. */
export async function trashEggOrder(
  propertyId: Ulid,
  id: string,
  byUserId: string,
  now: Date,
  db: Database = database(),
): Promise<boolean> {
  const rows = await db
    .update(eggOrders)
    .set({ deletedAt: now, deletedBy: byUserId, updatedAt: now })
    .where(
      and(eq(eggOrders.propertyId, propertyId), eq(eggOrders.id, id), isNull(eggOrders.deletedAt)),
    )
    .returning({ id: eggOrders.id });
  return rows.length > 0;
}
