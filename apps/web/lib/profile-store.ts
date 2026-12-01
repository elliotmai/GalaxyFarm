import { eq, isNull, and } from "drizzle-orm";

import { MINIMUM_PASSWORD_LENGTH, type Ulid } from "@galaxy-farm/core";
import { hashPassword, verifyPassword } from "@galaxy-farm/infra-auth";
import { users, type Database } from "@galaxy-farm/infra-db";

import { database } from "@/lib/credential-store";

/**
 * A person's own account details, as the portal's Profile page reads and
 * changes them (spec §5.7).
 *
 * Only their own row, found by the id on their session, never one named by
 * the browser. Email is shown but not changed here: it is how they sign in and
 * how the farm reaches them, so a typo would lock them out with no way back
 * but asking the farm, which is where a change belongs anyway.
 */

export interface Profile {
  readonly name: string;
  readonly email: string;
  readonly phone: string;
}

export async function readProfile(
  id: Ulid,
  db: Database = database(),
): Promise<Profile | undefined> {
  const [row] = await db
    .select({ name: users.name, email: users.email, phone: users.phone })
    .from(users)
    .where(and(eq(users.id, id), isNull(users.deletedAt)))
    .limit(1);
  return row === undefined
    ? undefined
    : { name: row.name, email: row.email, phone: row.phone ?? "" };
}

export function profileProblem(input: { readonly name: string; readonly phone: string }) {
  const name = input.name.trim();
  if (name.length < 2 || name.length > 120) return "Give your name.";
  if (input.phone.trim().length > 40) return "That phone number is too long.";
  return undefined;
}

export async function saveProfile(
  id: Ulid,
  input: { readonly name: string; readonly phone: string },
  now: Date,
  db: Database = database(),
): Promise<void> {
  const phone = input.phone.trim();
  await db
    .update(users)
    .set({ name: input.name.trim(), phone: phone === "" ? null : phone, updatedAt: now })
    .where(and(eq(users.id, id), isNull(users.deletedAt)));
}

export type PasswordChange = { readonly ok: true } | { readonly ok: false; readonly error: string };

/** Their current password first, so a phone left signed in is not enough to take the account. */
export async function changeOwnPassword(
  id: Ulid,
  current: string,
  next: string,
  now: Date,
  db: Database = database(),
): Promise<PasswordChange> {
  const chosen = next.normalize("NFKC");
  if (chosen.length < MINIMUM_PASSWORD_LENGTH) {
    return { ok: false, error: `Use at least ${MINIMUM_PASSWORD_LENGTH} characters.` };
  }
  const [row] = await db
    .select({ hash: users.passwordHash })
    .from(users)
    .where(and(eq(users.id, id), isNull(users.deletedAt)))
    .limit(1);
  if (row?.hash === null || row?.hash === undefined || row.hash === "") {
    return { ok: false, error: "This account has no password to change." };
  }
  if (!(await verifyPassword(current.normalize("NFKC"), row.hash))) {
    return { ok: false, error: "Your current password is not right." };
  }
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(chosen), updatedAt: now })
    .where(eq(users.id, id));
  return { ok: true };
}
