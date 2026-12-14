"use server";

import { MINIMUM_PASSWORD_LENGTH, stateFrom } from "@galaxy-farm/core";
import { hashPassword } from "@galaxy-farm/infra-auth";

import { signUpCustomer } from "@/lib/portal-store";
import { groupServiceOf, requestProblem, type ServiceKind } from "@/lib/service-requests";

/**
 * A customer making their own account (spec §5.7).
 *
 * Unauthenticated by necessity. What keeps it safe is what the account can
 * do: it is its own owner and sees only the cows it lists itself, so a
 * stranger who signs up gets their own empty portal and a line in the farm's
 * list. It comes with the first ask: what they need, about how many head
 * (a guess is fine, Eli) and when.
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
  /** Postal code of the state their cattle are in, or empty. */
  readonly state?: string | undefined;
  readonly password: string;
  /** A field people never see. Anything in it is a bot filling every box. */
  readonly website: string;
  readonly kind: string;
  /** Breeding only: how much of it the farm does. */
  readonly service?: string | undefined;
  readonly headCount: number;
  /** yyyy-mm-dd from a date field, or empty. */
  readonly preferredOn: string;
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
  const when = text(input.preferredOn);
  const kind = (text(input.kind) || "breeding") as ServiceKind;
  const ask = {
    kind,
    headCount: Number(input.headCount),
    preferredOn: /^\d{4}-\d{2}-\d{2}$/.test(when) ? new Date(`${when}T12:00:00Z`) : undefined,
    // A breeding ask needs a service. A form that sends none, or one the farm
    // does not offer, starts at full service; the farm changes it when it
    // gets in touch.
    service: kind === "breeding" ? (groupServiceOf(input.service) ?? "full") : undefined,
  };
  const askProblem = ask.kind === "other" ? "Choose breeding or boarding." : requestProblem(ask);
  if (askProblem !== undefined) return { ok: false, error: askProblem };
  if (password.length < MINIMUM_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Use at least ${MINIMUM_PASSWORD_LENGTH} characters. A phrase you will remember beats a word you will not.`,
    };
  }

  try {
    const result = await signUpCustomer(
      {
        name,
        email,
        phone,
        state: stateFrom(text(input.state)),
        passwordHash: await hashPassword(password),
        ask,
      },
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
    if (result.reason === "invalid") {
      return { ok: false, error: "Those details could not be saved. Check your name and email." };
    }
    return { ok: false, error: "Sign-up is not open yet." };
  } catch (error) {
    console.error("[signup]", error);
    return { ok: false, error: "Something at our end did not answer. Try again in a minute." };
  }
}
