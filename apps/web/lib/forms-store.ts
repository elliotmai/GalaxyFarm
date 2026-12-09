import { and, desc, eq, isNull } from "drizzle-orm";
import { encodeUlid, type Ulid } from "@galaxy-farm/core";
import { formSubmissions, type Database } from "@galaxy-farm/infra-db";
import { signatureFor, type SignedForm } from "@galaxy-farm/module-business";

import { database } from "@/lib/credential-store";

/**
 * Signed portal forms (spec §5.7, §7). Read and written here on the server
 * only. A signed row is never changed or removed: the customer signs each
 * template version once, and a newer version is a new signature.
 */

/** A stored signature, with the row id and the contact it belongs to. */
export interface StoredForm extends SignedForm {
  readonly id: Ulid;
  readonly contactId: Ulid;
}

function fromRow(row: typeof formSubmissions.$inferSelect): StoredForm {
  return {
    id: row.id as Ulid,
    contactId: row.contactId as Ulid,
    formId: row.formId,
    formVersion: row.formVersion,
    signedName: row.signedName,
    acknowledgements: row.acknowledgements,
    signedAt: row.signedAt,
  };
}

/** Everything this contact has signed, newest first. */
export async function signedFormsFor(
  input: { readonly propertyId: Ulid; readonly contactId: Ulid },
  db: Database = database(),
): Promise<StoredForm[]> {
  const rows = await db
    .select()
    .from(formSubmissions)
    .where(
      and(
        eq(formSubmissions.propertyId, input.propertyId),
        eq(formSubmissions.contactId, input.contactId),
        isNull(formSubmissions.deletedAt),
      ),
    )
    .orderBy(desc(formSubmissions.createdAt));
  return rows.map(fromRow);
}

export type SignOutcome =
  | { readonly ok: true; readonly form: StoredForm }
  | { readonly ok: false; readonly reason: "already-signed" };

/**
 * Record a signature. The caller has already checked the statements and the
 * name against the template. A second signature of the same template version
 * is refused, and nothing is written.
 */
export async function signForm(
  input: {
    readonly propertyId: Ulid;
    readonly contactId: Ulid;
    readonly userId: Ulid;
    readonly formId: string;
    readonly formVersion: number;
    readonly signedName: string;
    readonly acknowledgements: readonly string[];
  },
  now: Date,
  db: Database = database(),
): Promise<SignOutcome> {
  const existing = signatureFor(
    input.formId,
    input.formVersion,
    await signedFormsFor({ propertyId: input.propertyId, contactId: input.contactId }, db),
  );
  if (existing !== undefined) return { ok: false, reason: "already-signed" };

  const id = encodeUlid(now.getTime()) as Ulid;
  const [row] = await db
    .insert(formSubmissions)
    .values({
      id,
      propertyId: input.propertyId,
      createdAt: now,
      updatedAt: now,
      contactId: input.contactId,
      userId: input.userId,
      formId: input.formId,
      formVersion: input.formVersion,
      signedName: input.signedName,
      acknowledgements: [...input.acknowledgements],
      signedAt: now,
    })
    .returning();

  return { ok: true, form: fromRow(row!) };
}
