"use server";

import { revalidatePath } from "next/cache";

import { currentActor } from "@/lib/auth";
import { changeOwnPassword, profileProblem, saveProfile } from "@/lib/profile-store";

/**
 * The Profile page's changes. Always the signed-in person's own account,
 * read off their session here, never an id sent by the browser.
 */

type Outcome = { readonly ok: true } | { readonly ok: false; readonly error: string };

const text = (value: unknown) => (typeof value === "string" ? value : "");

export async function updateProfile(input: {
  readonly name: string;
  readonly phone: string;
}): Promise<Outcome> {
  const actor = await currentActor();
  if (actor === undefined) return { ok: false, error: "Sign in again to change your details." };
  const details = { name: text(input.name), phone: text(input.phone) };
  const problem = profileProblem(details);
  if (problem !== undefined) return { ok: false, error: problem };
  await saveProfile(actor.id, details, new Date());
  revalidatePath("/account/profile");
  return { ok: true };
}

export async function updatePassword(input: {
  readonly current: string;
  readonly next: string;
}): Promise<Outcome> {
  const actor = await currentActor();
  if (actor === undefined) return { ok: false, error: "Sign in again to change your password." };
  return changeOwnPassword(actor.id, text(input.current), text(input.next), new Date());
}
