import { and, desc, eq, isNull } from "drizzle-orm";

import { encodeUlid, type Ulid } from "@galaxy-farm/core";
import { serviceRequests, type Database } from "@galaxy-farm/infra-db";

import { database } from "@/lib/credential-store";
import { tellTheFarm } from "@/lib/portal-store";
import {
  REQUEST_STATUSES,
  SERVICE_KINDS,
  SERVICE_LABELS,
  type RequestInput,
  type RequestStatus,
  type ServiceKind,
  type ServiceRequest,
} from "@/lib/service-requests";

export * from "@/lib/service-requests";

/**
 * What customers ask the farm for from the portal, and the farm's answer
 * (spec §5.7). Read and written here on the server only.
 */

function fromRow(row: typeof serviceRequests.$inferSelect): ServiceRequest {
  return {
    id: row.id as Ulid,
    userId: row.userId as Ulid,
    contactId: row.contactId as Ulid,
    kind: (SERVICE_KINDS as readonly string[]).includes(row.kind)
      ? (row.kind as ServiceKind)
      : "other",
    headCount: row.headCount,
    ...(row.preferredOn === null ? {} : { preferredOn: row.preferredOn }),
    ...(row.notes === null ? {} : { notes: row.notes }),
    status: (REQUEST_STATUSES as readonly string[]).includes(row.status)
      ? (row.status as RequestStatus)
      : "requested",
    ...(row.decidedOn === null ? {} : { decidedOn: row.decidedOn }),
    ...(row.reply === null ? {} : { reply: row.reply }),
    createdAt: row.createdAt,
  };
}

export async function createRequest(
  input: RequestInput & {
    readonly propertyId: Ulid;
    readonly userId: Ulid;
    readonly contactId: Ulid;
    readonly customerName: string;
  },
  now: Date,
  db: Database = database(),
): Promise<ServiceRequest> {
  const id = encodeUlid(now.getTime()) as Ulid;
  const [row] = await db
    .insert(serviceRequests)
    .values({
      id,
      propertyId: input.propertyId,
      createdAt: now,
      updatedAt: now,
      userId: input.userId,
      contactId: input.contactId,
      kind: input.kind,
      headCount: input.headCount,
      preferredOn: input.preferredOn ?? null,
      notes: input.notes?.trim() || null,
      status: "requested",
    })
    .returning();

  const head = `${input.headCount} head`;
  await tellTheFarm(
    input.propertyId,
    `${input.customerName} asked for ${SERVICE_LABELS[input.kind].toLowerCase()}`,
    [
      `${input.customerName} asked for ${SERVICE_LABELS[input.kind].toLowerCase()}, ${head}.`,
      input.notes?.trim() ? `"${input.notes.trim()}"` : undefined,
      "Answer it under Customers.",
    ]
      .filter(Boolean)
      .join(" "),
    now,
    db,
  );
  return fromRow(row!);
}

/** One customer's requests, newest first. */
export async function requestsFor(
  propertyId: Ulid,
  contactId: Ulid,
  db: Database = database(),
): Promise<ServiceRequest[]> {
  const rows = await db
    .select()
    .from(serviceRequests)
    .where(
      and(
        eq(serviceRequests.propertyId, propertyId),
        eq(serviceRequests.contactId, contactId),
        isNull(serviceRequests.deletedAt),
      ),
    )
    .orderBy(desc(serviceRequests.createdAt));
  return rows.map(fromRow);
}

/** Every request on the farm, newest first. */
export async function allRequests(
  propertyId: Ulid,
  db: Database = database(),
): Promise<ServiceRequest[]> {
  const rows = await db
    .select()
    .from(serviceRequests)
    .where(and(eq(serviceRequests.propertyId, propertyId), isNull(serviceRequests.deletedAt)))
    .orderBy(desc(serviceRequests.createdAt));
  return rows.map(fromRow);
}

/** The customer takes back a request the farm has not answered yet. */
export async function withdrawRequest(
  input: { readonly propertyId: Ulid; readonly contactId: Ulid; readonly id: Ulid },
  now: Date,
  db: Database = database(),
): Promise<boolean> {
  const updated = await db
    .update(serviceRequests)
    .set({ status: "withdrawn", updatedAt: now })
    .where(
      and(
        eq(serviceRequests.id, input.id),
        eq(serviceRequests.propertyId, input.propertyId),
        eq(serviceRequests.contactId, input.contactId),
        eq(serviceRequests.status, "requested"),
      ),
    )
    .returning({ id: serviceRequests.id });
  return updated.length > 0;
}

/** The farm answers a request. A decline needs a reason the customer can read. */
export async function decideRequest(
  input: {
    readonly propertyId: Ulid;
    readonly id: Ulid;
    readonly approve: boolean;
    readonly reply?: string | undefined;
  },
  now: Date,
  db: Database = database(),
): Promise<boolean> {
  const updated = await db
    .update(serviceRequests)
    .set({
      status: input.approve ? "approved" : "declined",
      decidedOn: now,
      reply: input.reply?.trim() || null,
      updatedAt: now,
    })
    .where(
      and(
        eq(serviceRequests.id, input.id),
        eq(serviceRequests.propertyId, input.propertyId),
        eq(serviceRequests.status, "requested"),
      ),
    )
    .returning({ id: serviceRequests.id });
  return updated.length > 0;
}
