import { and, asc, count, eq, gt, isNull } from "drizzle-orm";

import { contactSchema, encodeUlid, type Animal, type Contact, type Ulid } from "@galaxy-farm/core";
import { properties, repositoryFor, users, type Database } from "@galaxy-farm/infra-db";
import type { GroupDropOff } from "@galaxy-farm/module-cattle";

import { database } from "@/lib/credential-store";
import { tellTheFarm } from "@/lib/farm-notice";
import { createRequest, moveAsks } from "@/lib/request-store";
import { tombstoned, writeRecords } from "@/lib/server-write";
import { SERVICE_LABELS, type RequestInput } from "@/lib/service-requests";

export { tellTheFarm } from "@/lib/farm-notice";

/**
 * Customers signing themselves up (spec §5.7).
 *
 * Anybody can make a customer account from `/signup`, and with it an owner
 * record of their own. They see only the cows that owner has, which at first
 * are the ones they list themselves.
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
  | { readonly ok: false; readonly reason: "taken" | "no_farm" | "busy" | "invalid" };

/**
 * Sign-ups the farm will take in an hour before it asks people to come back.
 * Every one emails the owners, and the form is open to anybody, so a script
 * filling it in a loop must run out of road quickly.
 */
export const SIGN_UPS_PER_HOUR = 10;

/** The note on an owner made by a sign-up, so the farm can tell them apart. */
export const SIGNED_UP_NOTE = "Signed up from the customer portal";

/**
 * A customer making their own account, and the owner record that goes with
 * it (spec §5.7, Eli 2026-11-30: customers add themselves and their cattle).
 *
 * Every sign-up is its own owner from the start, so the customer can list
 * their cows at once. It is never linked to an owner already on file: nobody
 * has checked that email, and signing up as "Edwin" must not show Edwin's
 * cows. When it looks like somebody the farm knows, the Customers page offers
 * to merge the two, and the farm decides.
 */
export async function signUpCustomer(
  input: {
    readonly name: string;
    readonly email: string;
    readonly phone?: string | undefined;
    readonly passwordHash: string;
    /** The first ask, which comes with the sign-up. */
    readonly ask: RequestInput;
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
  const name = input.name.trim();
  const phone = input.phone?.trim() || undefined;
  const [existing] = await db
    .select({ id: users.id, role: users.role, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  // A login removed in the past can be made again. Email is unique, so the
  // old row is the one reused.
  const reuse =
    existing !== undefined && existing.deletedAt !== null && existing.role === "customer";
  if (existing !== undefined && !reuse) return { ok: false, reason: "taken" };

  const contactId = encodeUlid(now.getTime()) as Ulid;
  const owner: Contact = {
    id: contactId,
    propertyId,
    createdAt: now,
    updatedAt: now,
    name,
    tags: ["customer"],
    phones: phone === undefined ? [] : [{ label: "Mobile", number: phone }],
    emails: [{ label: "Email", address: email }],
    notes: SIGNED_UP_NOTE,
  };
  if (!contactSchema.safeParse(owner).success) return { ok: false, reason: "invalid" };

  const id = reuse ? (existing.id as Ulid) : (encodeUlid(now.getTime() + 1) as Ulid);
  const fields = {
    updatedAt: now,
    name,
    passwordHash: input.passwordHash,
    phone: phone ?? null,
    active: true,
    contactId,
  };
  if (reuse) {
    await db
      .update(users)
      .set({ ...fields, createdAt: now, deletedAt: null, deletedBy: null, deletedReason: null })
      .where(eq(users.id, id));
  } else {
    await db
      .insert(users)
      .values({ id, propertyId, createdAt: now, email, role: "customer", ...fields });
  }

  const saved = await writeRecords(
    db,
    propertyId,
    `customer:${id}`,
    [{ entity: "contacts", operation: "create", recordId: contactId, after: owner }],
    now,
  );
  if (!saved.ok) {
    // No owner, no account: undo the login so they can try again.
    await db
      .update(users)
      .set({ deletedAt: now, deletedReason: "Sign-up could not be saved", contactId: null })
      .where(eq(users.id, id));
    return { ok: false, reason: "invalid" };
  }

  await createRequest(
    { ...input.ask, propertyId, userId: id, contactId, customerName: name, quiet: true },
    now,
    db,
  );
  await tellTheFarm(
    propertyId,
    `New customer: ${name}`,
    [
      `${name} signed up and asked for ${SERVICE_LABELS[input.ask.kind].toLowerCase()}, about ${input.ask.headCount} head.`,
      phone === undefined ? `Email ${email}.` : `Phone ${phone}, email ${email}.`,
      "Get in touch with them, then mark it under Customers.",
    ].join(" "),
    now,
    db,
  );
  return { ok: true, id };
}

/* ------------------------------------------------------------------------
 * Owners who might be the same person
 * ---------------------------------------------------------------------- */

const digits = (value: string) => value.replace(/\D/g, "").slice(-10);

export interface OwnerMatch {
  /** The owner a sign-up made. */
  readonly signedUpId: Ulid;
  /** An owner already on file with the same email or phone. */
  readonly existingId: Ulid;
  readonly existingName: string;
  readonly why: "email" | "phone";
}

/**
 * Sign-up owners that share an email or phone with an owner the farm already
 * had: most likely the same person, signing up for the first time.
 */
export function ownerMatches(owners: readonly Contact[]): OwnerMatch[] {
  const signedUp = owners.filter((owner) => owner.notes === SIGNED_UP_NOTE);
  const others = owners.filter((owner) => owner.notes !== SIGNED_UP_NOTE);
  const matches: OwnerMatch[] = [];
  for (const mine of signedUp) {
    const emails = new Set(mine.emails.map((entry) => entry.address.trim().toLowerCase()));
    const phones = new Set(mine.phones.map((entry) => digits(entry.number)).filter(Boolean));
    for (const other of others) {
      if (other.id === mine.id) continue;
      const byEmail = other.emails.some((entry) => emails.has(entry.address.trim().toLowerCase()));
      const byPhone = other.phones.some((entry) => phones.has(digits(entry.number)));
      if (byEmail || byPhone) {
        matches.push({
          signedUpId: mine.id,
          existingId: other.id,
          existingName: other.name,
          why: byEmail ? "email" : "phone",
        });
        break;
      }
    }
  }
  return matches;
}

/**
 * Fold a sign-up's owner into the owner the farm already had: the login, the
 * asks, the contact log, any cows they listed and any groups they are in
 * move across, and the
 * sign-up's owner is deleted (restorable from Trash).
 */
export async function mergeOwners(
  input: {
    readonly propertyId: Ulid;
    readonly from: Ulid;
    readonly into: Ulid;
    readonly actorId: Ulid;
  },
  now: Date,
  db: Database = database(),
): Promise<ApproveResult> {
  if (input.from === input.into) return { ok: false, error: "Those are the same owner." };
  const contacts = repositoryFor<Contact>(db, "contacts");
  const [from, into] = await Promise.all([
    contacts.findById(input.from),
    contacts.findById(input.into),
  ]);
  const live = (contact: Contact | undefined) =>
    contact !== undefined &&
    contact.propertyId === input.propertyId &&
    contact.deletedAt === undefined;
  if (!live(from) || !live(into)) return { ok: false, error: "One of those owners is gone." };

  const animals = (
    await repositoryFor<Animal>(db, "animals").list({ propertyId: input.propertyId })
  ).filter((animal) => animal.ownerId === input.from);
  // Groups they were already put in follow them too, or the portal loses them.
  const drops = (
    await repositoryFor<GroupDropOff>(db, "groupDropOffs").list({ propertyId: input.propertyId })
  ).filter((drop) => drop.ownerId === input.from);
  const deviceId = `person:${input.actorId}`;
  const saved = await writeRecords(
    db,
    input.propertyId,
    deviceId,
    [
      ...animals.map((animal) => ({
        entity: "animals",
        operation: "update" as const,
        recordId: animal.id,
        before: animal,
        after: { ...animal, ownerId: input.into, updatedAt: now },
      })),
      ...drops.map((drop) => ({
        entity: "groupDropOffs",
        operation: "update" as const,
        recordId: drop.id,
        before: drop,
        after: { ...drop, ownerId: input.into, updatedAt: now },
      })),
      {
        entity: "contacts",
        operation: "delete" as const,
        recordId: input.from,
        before: from!,
        after: tombstoned(from!, input.actorId, `Merged into ${into!.name}`, now),
      },
    ],
    now,
  );
  if (!saved.ok) return saved;
  await db
    .update(users)
    .set({ contactId: input.into, updatedAt: now })
    .where(and(eq(users.propertyId, input.propertyId), eq(users.contactId, input.from)));
  await moveAsks(input.propertyId, input.from, input.into, now, db);
  return { ok: true };
}

export type ApproveResult = { readonly ok: true } | { readonly ok: false; readonly error: string };
