import { and, desc, eq, inArray, isNull } from "drizzle-orm";

import { encodeUlid, type Ulid } from "@galaxy-farm/core";
import { customerContacts, serviceRequests, users, type Database } from "@galaxy-farm/infra-db";

import { database } from "@/lib/credential-store";
import { tellTheFarm } from "@/lib/farm-notice";
import {
  CONTACT_METHODS,
  OPEN_STATUSES,
  REQUEST_STATUSES,
  SERVICE_KINDS,
  SERVICE_LABELS,
  type ContactMethod,
  type CustomerContactLog,
  type GroupService,
  type RequestInput,
  type RequestStatus,
  type ServiceKind,
  type ServiceRequest,
  groupServiceOf,
} from "@/lib/service-requests";

export * from "@/lib/service-requests";

/**
 * What customers ask the farm for from the portal, and the farm's answer
 * (spec §5.7). Read and written here on the server only.
 */

function fromRow(row: typeof serviceRequests.$inferSelect): ServiceRequest {
  const service = row.kind === "breeding" ? groupServiceOf(row.service) : undefined;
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
    ...(row.contactedAt === null ? {} : { contactedAt: row.contactedAt }),
    ...(row.groupId === null ? {} : { groupId: row.groupId as Ulid }),
    ...(service === undefined ? {} : { service }),
    createdAt: row.createdAt,
  };
}

export async function createRequest(
  input: RequestInput & {
    readonly propertyId: Ulid;
    readonly userId: Ulid;
    readonly contactId: Ulid;
    readonly customerName: string;
    /** Sign-up tells the farm itself, in one message with the account. */
    readonly quiet?: boolean | undefined;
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
      service: input.kind === "breeding" ? (input.service ?? null) : null,
      status: "requested",
    })
    .returning();

  if (input.quiet === true) return fromRow(row!);
  const head = `about ${input.headCount} head`;
  await tellTheFarm(
    input.propertyId,
    `${input.customerName} asked for ${SERVICE_LABELS[input.kind].toLowerCase()}`,
    [
      `${input.customerName} asked for ${SERVICE_LABELS[input.kind].toLowerCase()}, ${head}.`,
      input.notes?.trim() ? `"${input.notes.trim()}"` : undefined,
      "Get in touch with them, then mark it under Customers.",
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

/**
 * The farm changes the service on a breeding ask that is still open (Eli, decision
 * 60). An ask already in a group keeps the service it was put in with.
 */
export async function setRequestService(
  input: { readonly propertyId: Ulid; readonly id: Ulid; readonly service: GroupService },
  now: Date,
  db: Database = database(),
): Promise<boolean> {
  const updated = await db
    .update(serviceRequests)
    .set({ service: input.service, updatedAt: now })
    .where(
      and(
        eq(serviceRequests.id, input.id),
        eq(serviceRequests.propertyId, input.propertyId),
        eq(serviceRequests.kind, "breeding"),
        isNull(serviceRequests.deletedAt),
        inArray(serviceRequests.status, [...OPEN_STATUSES]),
      ),
    )
    .returning({ id: serviceRequests.id });
  return updated.length > 0;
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
        inArray(serviceRequests.status, [...OPEN_STATUSES]),
      ),
    )
    .returning({ id: serviceRequests.id });
  return updated.length > 0;
}

/**
 * The farm turns an ask away. A reason the customer can read is needed. The
 * account stays (Eli): they can sign in, read the answer and ask again.
 */
export async function turnAwayRequest(
  input: { readonly propertyId: Ulid; readonly id: Ulid; readonly reply: string },
  now: Date,
  db: Database = database(),
): Promise<boolean> {
  const updated = await db
    .update(serviceRequests)
    .set({ status: "declined", decidedOn: now, reply: input.reply.trim() || null, updatedAt: now })
    .where(
      and(
        eq(serviceRequests.id, input.id),
        eq(serviceRequests.propertyId, input.propertyId),
        inArray(serviceRequests.status, [...OPEN_STATUSES]),
      ),
    )
    .returning({ id: serviceRequests.id });
  return updated.length > 0;
}

/**
 * The ask is in a group. Only after the farm got in touch: every group entry
 * needs a contact first, returning customers too.
 */
export async function markRequestAdded(
  input: {
    readonly propertyId: Ulid;
    readonly id: Ulid;
    readonly groupId?: Ulid | undefined;
    readonly reply?: string | undefined;
  },
  now: Date,
  db: Database = database(),
): Promise<boolean> {
  const updated = await db
    .update(serviceRequests)
    .set({
      status: "approved",
      decidedOn: now,
      groupId: input.groupId ?? null,
      reply: input.reply?.trim() || null,
      updatedAt: now,
    })
    .where(
      and(
        eq(serviceRequests.id, input.id),
        eq(serviceRequests.propertyId, input.propertyId),
        eq(serviceRequests.status, "contacted"),
      ),
    )
    .returning({ id: serviceRequests.id });
  return updated.length > 0;
}

/** Back to "contacted", when adding to a group could not be saved after all. */
export async function reopenRequest(
  input: { readonly propertyId: Ulid; readonly id: Ulid },
  now: Date,
  db: Database = database(),
): Promise<void> {
  await db
    .update(serviceRequests)
    .set({ status: "contacted", decidedOn: null, groupId: null, reply: null, updatedAt: now })
    .where(
      and(
        eq(serviceRequests.id, input.id),
        eq(serviceRequests.propertyId, input.propertyId),
        eq(serviceRequests.status, "approved"),
      ),
    );
}

/* ------------------------------------------------------------------------
 * Getting in touch
 * ---------------------------------------------------------------------- */

function contactFromRow(
  row: typeof customerContacts.$inferSelect,
  names: ReadonlyMap<string, string>,
): CustomerContactLog {
  return {
    id: row.id as Ulid,
    contactId: row.contactId as Ulid,
    ...(row.requestId === null ? {} : { requestId: row.requestId as Ulid }),
    byUserId: row.byUserId as Ulid,
    byName: names.get(row.byUserId),
    method: (CONTACT_METHODS as readonly string[]).includes(row.method)
      ? (row.method as ContactMethod)
      : "call",
    reached: row.reached,
    at: row.at,
    ...(row.note === null ? {} : { note: row.note }),
  };
}

/**
 * Log getting in touch about an ask, or trying to. A contact that reached
 * them moves the ask on to "contacted"; a try that got nobody only goes in
 * the log, and the ask stays on the farm's list.
 */
export async function logContact(
  input: {
    readonly propertyId: Ulid;
    readonly requestId: Ulid;
    readonly byUserId: Ulid;
    readonly method: ContactMethod;
    readonly reached: boolean;
    readonly at: Date;
    readonly note?: string | undefined;
  },
  now: Date,
  db: Database = database(),
): Promise<boolean> {
  const [request] = await db
    .select()
    .from(serviceRequests)
    .where(
      and(
        eq(serviceRequests.id, input.requestId),
        eq(serviceRequests.propertyId, input.propertyId),
        isNull(serviceRequests.deletedAt),
      ),
    )
    .limit(1);
  if (request === undefined || !(OPEN_STATUSES as readonly string[]).includes(request.status)) {
    return false;
  }
  await db.insert(customerContacts).values({
    id: encodeUlid(now.getTime()),
    propertyId: input.propertyId,
    createdAt: now,
    updatedAt: now,
    contactId: request.contactId,
    requestId: request.id,
    byUserId: input.byUserId,
    method: input.method,
    reached: input.reached,
    at: input.at,
    note: input.note?.trim().slice(0, 2000) || null,
  });
  if (input.reached && request.status === "requested") {
    await db
      .update(serviceRequests)
      .set({ status: "contacted", contactedAt: input.at, updatedAt: now })
      .where(and(eq(serviceRequests.id, request.id), eq(serviceRequests.status, "requested")));
  }
  return true;
}

/** The farm's contact log, newest first: for one owner, or the whole farm. */
export async function contactLog(
  propertyId: Ulid,
  contactId?: Ulid,
  db: Database = database(),
): Promise<CustomerContactLog[]> {
  const rows = await db
    .select()
    .from(customerContacts)
    .where(
      and(
        eq(customerContacts.propertyId, propertyId),
        isNull(customerContacts.deletedAt),
        ...(contactId === undefined ? [] : [eq(customerContacts.contactId, contactId)]),
      ),
    )
    .orderBy(desc(customerContacts.at));
  const people = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(eq(users.propertyId, propertyId));
  const names = new Map(people.map((person) => [person.id, person.name]));
  return rows.map((row) => contactFromRow(row, names));
}

/** Move an owner's asks and contact log to another owner, when two are merged. */
export async function moveAsks(
  propertyId: Ulid,
  from: Ulid,
  to: Ulid,
  now: Date,
  db: Database = database(),
): Promise<void> {
  await db
    .update(serviceRequests)
    .set({ contactId: to, updatedAt: now })
    .where(and(eq(serviceRequests.propertyId, propertyId), eq(serviceRequests.contactId, from)));
  await db
    .update(customerContacts)
    .set({ contactId: to, updatedAt: now })
    .where(and(eq(customerContacts.propertyId, propertyId), eq(customerContacts.contactId, from)));
}
