"use server";

import { revalidatePath } from "next/cache";

import { can, isUlid, type Actor } from "@galaxy-farm/core";

import { currentActor, signIn } from "@/lib/auth";
import {
  breederLinkLive,
  breederLogHeat,
  breederMarkBred,
  breederTickFeeding,
} from "@/lib/breeder-store";

/**
 * The breeder's writes (spec §5.2). Each one re-checks who is asking: a
 * server action is a POST endpoint, and a revoked link has to stop working on
 * the next tap, not when the session runs out.
 */

export type BreederActionResult =
  { readonly ok: true } | { readonly ok: false; readonly error: string };

const REFUSED = "This link no longer works. Ask for a new one.";

async function breeder(): Promise<{ actor: Actor; deviceId: string } | undefined> {
  const actor = await currentActor();
  if (actor === undefined || !can(actor, "breeding.log", new Date())) return undefined;
  // An owner or member trying the page out writes as themselves.
  if (actor.role !== "breeder") return { actor, deviceId: `person:${actor.id}` };
  const linkId = actor.breederLinkId;
  if (linkId === undefined || !isUlid(linkId)) return undefined;
  if (!(await breederLinkLive(actor.propertyId, linkId))) return undefined;
  return { actor, deviceId: `breeder:${linkId}` };
}

/** A time from the form, never in the future and never more than two days back. */
function when(value: string | undefined): Date {
  const now = new Date();
  if (value === undefined || value === "") return now;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return now;
  if (parsed.getTime() > now.getTime()) return now;
  if (now.getTime() - parsed.getTime() > 2 * 24 * 3600_000) return now;
  return parsed;
}

export async function logHeat(input: {
  animalId: string;
  standing: boolean;
  at?: string;
}): Promise<BreederActionResult> {
  const who = await breeder();
  if (who === undefined) return { ok: false, error: REFUSED };
  if (!isUlid(input.animalId)) return { ok: false, error: "That cow is not in the group." };
  const result = await breederLogHeat({
    propertyId: who.actor.propertyId,
    deviceId: who.deviceId,
    animalId: input.animalId,
    observedAt: when(input.at),
    standing: input.standing === true,
  });
  revalidatePath("/breeder");
  return result.ok ? { ok: true } : { ok: false, error: result.reason };
}

export async function markBred(input: {
  animalId: string;
  at?: string;
}): Promise<BreederActionResult> {
  const who = await breeder();
  if (who === undefined) return { ok: false, error: REFUSED };
  if (!isUlid(input.animalId)) return { ok: false, error: "That cow is not in the group." };
  const result = await breederMarkBred({
    propertyId: who.actor.propertyId,
    deviceId: who.deviceId,
    animalId: input.animalId,
    at: when(input.at),
  });
  revalidatePath("/breeder");
  return result.ok ? { ok: true } : { ok: false, error: result.reason };
}

export async function tickFeeding(input: {
  key: string;
  done: boolean;
}): Promise<BreederActionResult> {
  const who = await breeder();
  if (who === undefined) return { ok: false, error: REFUSED };
  if (typeof input.key !== "string" || input.key.length === 0 || input.key.length > 200) {
    return { ok: false, error: "That feeding is not on today's list." };
  }
  const result = await breederTickFeeding({
    propertyId: who.actor.propertyId,
    actorId: who.actor.id,
    deviceId: who.deviceId,
    key: input.key,
    done: input.done === true,
  });
  revalidatePath("/breeder");
  return result.ok ? { ok: true } : { ok: false, error: result.reason };
}

/** Opening the link: the token from the address signs him in. */
export async function openBreederLink(token: string): Promise<BreederActionResult> {
  // Someone already signed in to the farm (the owner checking the link works)
  // keeps their own session and sees the page as themselves.
  const current = await currentActor();
  if (current !== undefined && current.role !== "breeder") return { ok: true };
  if (typeof token !== "string" || token.length < 20 || token.length > 200) {
    return { ok: false, error: REFUSED };
  }
  try {
    const outcome = await signIn("breeder-link", { token, redirect: false });
    if (typeof outcome === "string" && new URL(outcome, "http://x").searchParams.has("error")) {
      return { ok: false, error: REFUSED };
    }
  } catch (error: unknown) {
    console.error("[breeder:link] sign-in failed", error);
    return { ok: false, error: REFUSED };
  }
  return { ok: true };
}
