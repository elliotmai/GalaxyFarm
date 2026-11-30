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
  // Anyone can post to this, so nothing about the shape is taken on trust.
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  if (text(input.website).trim() !== "") return { ok: true };

  const name = text(input.name).trim();
  const email = text(input.email).trim();
  const phone = text(input.phone).trim();
  const password = text(input.password).normalize("NFKC");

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
    if (result.reason === "taken") {
      return { ok: false, error: "There is already an account with that email. Sign in instead." };
    }
    if (result.reason === "busy") {
      return {
        ok: false,
        error: "A lot of people have signed up in the last hour. Try again later.",
      };
    }
    return { ok: false, error: "Sign-up is not open yet." };
  } catch (error) {
    console.error("[signup]", error);
    return { ok: false, error: "Something at our end did not answer. Try again in a minute." };
  }
}
