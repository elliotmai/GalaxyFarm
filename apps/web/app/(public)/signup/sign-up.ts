"use server";

import { MINIMUM_PASSWORD_LENGTH } from "@galaxy-farm/core";
import { hashPassword } from "@galaxy-farm/infra-auth";

import { signUpCustomer } from "@/lib/portal-store";

/**
 * A customer making their own account (spec §5.7).
 *
 * Unauthenticated by necessity. What keeps it safe is what the account can
 * do: until the farm links it to an owner it sees no cattle at all, so a
 * stranger who signs up gets an empty portal and a line in the farm's list.
 *
 * Like accepting an invitation, it does not sign them in. They sign in with
 * what they just chose, like anybody else.
 */

export type SignUpOutcome = { readonly ok: true } | { readonly ok: false; readonly error: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function signUp(input: {
  readonly name: string;
  readonly email: string;
  readonly phone: string;
  readonly password: string;
  /** A field people never see. Anything in it is a bot filling every box. */
  readonly website: string;
}): Promise<SignUpOutcome> {
  if (input.website.trim() !== "") return { ok: true };

  const name = input.name.trim();
  const email = input.email.trim();
  const phone = input.phone.trim();
  const password = input.password.normalize("NFKC");

  if (name.length < 2 || name.length > 120) return { ok: false, error: "Give your name." };
  if (!EMAIL.test(email) || email.length > 200) {
    return { ok: false, error: "That email address does not look right." };
  }
  if (phone.length > 40) return { ok: false, error: "That phone number is too long." };
  if (password.length < MINIMUM_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Use at least ${MINIMUM_PASSWORD_LENGTH} characters. A phrase you will remember beats a word you will not.`,
    };
  }

  try {
    const result = await signUpCustomer(
      { name, email, phone, passwordHash: await hashPassword(password) },
      new Date(),
    );
    if (result.ok) return { ok: true };
    return result.reason === "taken"
      ? { ok: false, error: "There is already an account with that email. Sign in instead." }
      : { ok: false, error: "Sign-up is not open yet." };
  } catch (error) {
    console.error("[signup]", error);
    return { ok: false, error: "Something at our end did not answer. Try again in a minute." };
  }
}
