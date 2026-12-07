"use server";

import { revalidatePath } from "next/cache";

import { type Ulid } from "@galaxy-farm/core";
import { checkSignature, formTemplate } from "@galaxy-farm/module-business";

import { currentActor } from "@/lib/auth";
import { signForm as recordSignature } from "@/lib/forms-store";

import { customerContact } from "./_data";

/**
 * A customer signs a portal form. The contact is read from their own account
 * here, never taken from the browser, and the template and its version come
 * from the server's copy of the form, not from what was sent.
 */

type Outcome = { readonly ok: true } | { readonly ok: false; readonly error: string };

export async function signForm(input: {
  readonly formId: string;
  readonly acknowledgements: readonly string[];
  readonly signedName: string;
}): Promise<Outcome> {
  const who = await customerContact(await currentActor());
  if (who === undefined) {
    return { ok: false, error: "You can sign forms once the farm has set up your account." };
  }

  const formId = String(input.formId ?? "");
  const template = formTemplate(formId);
  if (template === undefined) return { ok: false, error: "That form does not exist." };

  const check = checkSignature(formId, {
    acknowledgements: Array.isArray(input.acknowledgements)
      ? input.acknowledgements.map((key) => String(key))
      : [],
    signedName: String(input.signedName ?? "").slice(0, 200),
  });
  if (!check.ok) return { ok: false, error: check.problems.join(" ") };

  const outcome = await recordSignature(
    {
      propertyId: who.actor.propertyId,
      contactId: who.contactId,
      userId: who.actor.id as Ulid,
      formId: template.id,
      formVersion: template.version,
      signedName: check.signedName,
      acknowledgements: check.acknowledgements,
    },
    new Date(),
  );
  if (!outcome.ok) {
    return { ok: false, error: "You have already signed this version of the form." };
  }

  revalidatePath("/account/forms");
  revalidatePath(`/account/forms/${template.id}`);
  return { ok: true };
}
