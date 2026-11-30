import { and, asc, count, eq, gt, isNull } from "drizzle-orm";

import {
  contactSchema,
  diff,
  encodeUlid,
  systemClock,
  type Contact,
  type FieldValue,
  type Ulid,
} from "@galaxy-farm/core";
import { properties, users, type Database } from "@galaxy-farm/infra-db";

import { farmContact } from "@/lib/account-store";
import { applyPushAndMark } from "@/lib/change-stamp";
import { database } from "@/lib/credential-store";
import { alertNotifier } from "@/lib/notifier";
import { listUsers, tombstoneUser } from "@/lib/user-store";

/**
 * Customers signing themselves up, and the farm letting them in (spec §5.7).
 *
 * Anybody can make a customer account from `/signup`. What they cannot do is
 * see anything: an account sees the animals of the contact it is linked to,
 * and a self-made account is linked to nobody until the farm says which owner
 * it is. Without that step, signing up as "Edwin" would show Edwin's cows to
 * whoever typed his name.
 */

/** The farm this deployment runs: the first property made, still live. */
export async function farmPropertyId(db: Database = database()): Promise<Ulid | undefined> {
  const [row] = await db
    .select({ id: properties.id })
    .from(properties)
    .where(isNull(properties.deletedAt))
    .orderBy(asc(properties.createdAt))
    .limit(1);
  return row?.id as Ulid | undefined;
}

export type SignUpResult =
  | { readonly ok: true; readonly id: Ulid }
  | { readonly ok: false; readonly reason: "taken" | "no_farm" | "busy" };

/**
 * Sign-ups the farm will take in an hour before it asks people to come back.
 * Every one emails the owners, and the form is open to anybody, so a script
 * filling it in a loop must run out of road quickly.
 */
export const SIGN_UPS_PER_HOUR = 10;

export async function signUpCustomer(
  input: {
    readonly name: string;
    readonly email: string;
    readonly phone?: string | undefined;
    readonly passwordHash: string;
  },
  now: Date,
  db: Database = database(),
): Promise<SignUpResult> {
  const propertyId = await farmPropertyId(db);
  if (propertyId === undefined) return { ok: false, reason: "no_farm" };

  const [recent] = await db
    .select({ n: count() })
    .from(users)
    .where(
      and(
        eq(users.propertyId, propertyId),
        eq(users.role, "customer"),
        gt(users.createdAt, new Date(now.getTime() - 60 * 60 * 1000)),
      ),
    );
  if ((recent?.n ?? 0) >= SIGN_UPS_PER_HOUR) return { ok: false, reason: "busy" };

  const email = input.email.trim().toLowerCase();
  const [existing] = await db
    .select({
      id: users.id,
      role: users.role,
      contactId: users.contactId,
      deletedAt: users.deletedAt,
    })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  const fields = {
    updatedAt: now,
    name: input.name.trim(),
    passwordHash: input.passwordHash,
    phone: input.phone?.trim() || null,
    active: true,
  };

  let id: Ulid;
  if (existing === undefined) {
    id = encodeUlid(now.getTime()) as Ulid;
    await db.insert(users).values({
      id,
      propertyId,
      createdAt: now,
      email,
      role: "customer",
      ...fields,
    });
  } else if (
    // A sign-up the farm turned away can try again, and lands back in the
    // waiting list. Email is unique, so the old row is the one reused.
    existing.deletedAt !== null &&
    existing.role === "customer" &&
    existing.contactId === null
  ) {
    id = existing.id as Ulid;
    await db
      .update(users)
      .set({ ...fields, createdAt: now, deletedAt: null, deletedBy: null, deletedReason: null })
      .where(eq(users.id, id));
  } else {
    return { ok: false, reason: "taken" };
  }

  await tellTheFarm(
    propertyId,
    "A new customer signed up",
    `${input.name.trim()} (${email}) made an account. Approve them under Customers to let them see their cattle.`,
    now,
    db,
  );
  return { ok: true, id };
}

export interface PendingCustomer {
  readonly id: Ulid;
  readonly name: string;
  readonly email: string;
  readonly phone?: string | undefined;
  readonly createdAt: Date;
}

/** Customer accounts nobody has linked to an owner yet, oldest first. */
export async function pendingCustomers(
  propertyId: Ulid,
  db: Database = database(),
): Promise<PendingCustomer[]> {
  const rows = await db
    .select()
    .from(users)
    .where(
      and(
        eq(users.propertyId, propertyId),
        eq(users.role, "customer"),
        eq(users.active, true),
        isNull(users.contactId),
        isNull(users.deletedAt),
      ),
    )
    .orderBy(asc(users.createdAt));
  return rows.map((row) => ({
    id: row.id as Ulid,
    name: row.name,
    email: row.email,
    ...(row.phone === null ? {} : { phone: row.phone }),
    createdAt: row.createdAt,
  }));
}

async function pendingRow(propertyId: Ulid, userId: Ulid, db: Database) {
  const [row] = await db
    .select()
    .from(users)
    .where(
      and(
        eq(users.id, userId),
        eq(users.propertyId, propertyId),
        eq(users.role, "customer"),
        isNull(users.contactId),
        isNull(users.deletedAt),
      ),
    )
    .limit(1);
  return row;
}

export type ApproveResult = { readonly ok: true } | { readonly ok: false; readonly error: string };

/**
 * Let a pending customer in, as an owner already on file or as a new one.
 *
 * A new owner is a contact tagged customer, made through the push path so
 * every device has them on its next pull.
 */
export async function approveCustomer(
  input: {
    readonly propertyId: Ulid;
    readonly userId: Ulid;
    /** An existing contact, or undefined to make a new one from the sign-up. */
    readonly contactId?: Ulid | undefined;
    readonly actorId: Ulid;
  },
  now: Date,
  db: Database = database(),
): Promise<ApproveResult> {
  const row = await pendingRow(input.propertyId, input.userId, db);
  if (row === undefined) return { ok: false, error: "That account is no longer waiting." };

  /**
   * Link the account, only if it is still waiting. Done before any new owner
   * is made, so two people pressing Approve at once, or one approving while
   * another turns them away, cannot leave a second owner behind or link an
   * account that is gone.
   */
  const claim = async (contactId: Ulid) =>
    (
      await db
        .update(users)
        .set({ contactId, updatedAt: now })
        .where(and(eq(users.id, input.userId), isNull(users.contactId), isNull(users.deletedAt)))
        .returning({ id: users.id })
    ).length > 0;
  const gone = { ok: false, error: "That account is no longer waiting." } as const;

  if (input.contactId !== undefined) {
    const contactId = await farmContact(input.propertyId, input.contactId, db);
    if (contactId === undefined) return { ok: false, error: "Choose an owner from the list." };
    return (await claim(contactId)) ? { ok: true } : gone;
  }

  {
    const id = encodeUlid(now.getTime()) as Ulid;
    const record: Contact = {
      id,
      propertyId: input.propertyId,
      createdAt: now,
      updatedAt: now,
      name: row.name,
      tags: ["customer"],
      phones: row.phone === null ? [] : [{ label: "Mobile", number: row.phone }],
      emails: [{ label: "Email", address: row.email }],
      notes: "Signed up from the customer portal",
    };
    if (!contactSchema.safeParse(record).success) {
      return {
        ok: false,
        error: "Their details do not make a valid owner. Pick one from the list.",
      };
    }
    if (!(await claim(id))) return gone;
    const result = await applyPushAndMark(
      db,
      [
        {
          id: encodeUlid(now.getTime()),
          operation: "create",
          patch: {
            entity: "contacts",
            recordId: id,
            changes: diff({}, record as unknown as Record<string, FieldValue>, {
              at: now,
              deviceId: `person:${input.actorId}`,
            }),
          },
          queuedAt: now,
          deviceId: `person:${input.actorId}`,
          attempts: 0,
        },
      ],
      {
        propertyId: input.propertyId,
        clock: systemClock(),
        ids: { next: () => encodeUlid(now.getTime()) },
      },
    );
    if (result.rejected.length > 0) {
      // Back to waiting, so they can be approved again.
      await db
        .update(users)
        .set({ contactId: null, updatedAt: now })
        .where(and(eq(users.id, input.userId), eq(users.contactId, id)));
      return { ok: false, error: result.rejected[0]?.reason ?? "The owner could not be saved." };
    }
    return { ok: true };
  }
}

/** Turn a sign-up away: the account is tombstoned and can no longer sign in. */
export async function declineCustomer(
  input: { readonly propertyId: Ulid; readonly userId: Ulid; readonly actorId: Ulid },
  now: Date,
  db: Database = database(),
): Promise<boolean> {
  const row = await pendingRow(input.propertyId, input.userId, db);
  if (row === undefined) return false;
  await tombstoneUser(input.userId, input.actorId, now, "Sign-up declined", db);
  return true;
}

/**
 * Tell the owners and members something happened in the portal.
 *
 * Best effort: a sign-up or a request is saved whether or not anybody can be
 * told, and the Customers page shows it either way.
 */
export async function tellTheFarm(
  propertyId: Ulid,
  subject: string,
  body: string,
  now: Date,
  db: Database = database(),
): Promise<void> {
  try {
    const send = alertNotifier(process.env, db);
    if (send === undefined) return;
    const recipients = (await listUsers(propertyId, now, db))
      .filter((managed) => managed.state === "active")
      .filter((managed) => managed.user.role === "owner" || managed.user.role === "member");
    for (const managed of recipients) {
      await send
        .send({ to: managed.user.email, subject, body, trigger: "new_booking_request" })
        .catch((error: unknown) => console.error("[portal:notify]", error));
    }
  } catch (error) {
    console.error("[portal:notify]", error);
  }
}
