"use server";

import { revalidatePath } from "next/cache";

import { can, isUlid, type Actor, type Ulid } from "@galaxy-farm/core";

import { currentActor, signIn } from "@/lib/auth";
import {
  breederLinkLive,
  breederLogHeat,
  breederMarkBred,
  breederPlanBull,
  breederTickFeeding,
  breederUndoHeat,
} from "@/lib/breeder-store";
import {
  addNote,
  breederLinkName,
  logHay,
  pinNote,
  takeBackHay,
  unwipeNote,
  wipeNote,
} from "@/lib/office-store";
import { isDeviceLive } from "@/lib/device-store";
import { findUser } from "@/lib/user-store";

/**
 * The breeder's writes (spec §5.2). Each one re-checks who is asking: a
 * server action is a POST endpoint, and a revoked link has to stop working on
 * the next tap, not when the session runs out.
 */

export type BreederActionResult =
  | {
      readonly ok: true;
      /** The record just written, when it can be taken back. */ readonly id?: string;
    }
  | { readonly ok: false; readonly error: string };

const REFUSED = "This link no longer works. Ask for a new one.";

async function breeder(): Promise<{ actor: Actor; deviceId: string } | undefined> {
  const actor = await currentActor();
  if (actor === undefined || !can(actor, "breeding.log", new Date())) return undefined;
  // The office tablet, paired like a barn screen: only while it is not revoked.
  if (actor.role === "kiosk") {
    const device = actor.deviceId;
    if (device === undefined || !isUlid(device)) return undefined;
    if (!(await isDeviceLive(device, actor.propertyId))) return undefined;
    return { actor, deviceId: `kiosk:${device}` };
  }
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
}): Promise<BreederActionResult & { readonly id?: string }> {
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
  revalidatePath("/kiosk/office");
  // The id is what the confirmation's Undo hands back.
  return result.ok ? { ok: true, id: result.id } : { ok: false, error: result.reason };
}

/** The Undo on "standing heat logged": takes back a heat logged a moment ago. */
export async function undoHeat(input: { heatId: string }): Promise<BreederActionResult> {
  const who = await breeder();
  if (who === undefined) return { ok: false, error: REFUSED };
  if (!isUlid(input.heatId)) return { ok: false, error: "That heat is not on file." };
  const result = await breederUndoHeat({
    propertyId: who.actor.propertyId,
    deviceId: who.deviceId,
    by: who.actor.id,
    heatId: input.heatId,
  });
  revalidatePath("/breeder");
  revalidatePath("/kiosk/office");
  return result.ok ? { ok: true } : { ok: false, error: result.reason };
}

export async function markBred(input: {
  animalId: string;
  at?: string;
  strawId?: string;
  note?: string;
}): Promise<BreederActionResult> {
  const who = await breeder();
  if (who === undefined) return { ok: false, error: REFUSED };
  if (!isUlid(input.animalId)) return { ok: false, error: "That cow is not in the group." };
  if (input.strawId !== undefined && !isUlid(input.strawId)) {
    return { ok: false, error: "That bull is not in the tank." };
  }
  const result = await breederMarkBred({
    propertyId: who.actor.propertyId,
    deviceId: who.deviceId,
    animalId: input.animalId,
    at: when(input.at),
    ...(input.strawId === undefined ? {} : { strawId: input.strawId as Ulid }),
    ...(typeof input.note === "string" ? { note: input.note } : {}),
  });
  revalidatePath("/breeder");
  revalidatePath("/kiosk/office");
  refreshOffice();
  return result.ok ? { ok: true } : { ok: false, error: result.reason };
}

/** Plan her bull ahead of breeding day; no straw takes the plan off. */
export async function planBull(input: {
  animalId: string;
  strawId?: string;
}): Promise<BreederActionResult> {
  const who = await breeder();
  if (who === undefined) return { ok: false, error: REFUSED };
  if (!isUlid(input.animalId)) return { ok: false, error: "That cow is not in the group." };
  if (input.strawId !== undefined && !isUlid(input.strawId)) {
    return { ok: false, error: "That bull is not in the tank." };
  }
  const result = await breederPlanBull({
    propertyId: who.actor.propertyId,
    deviceId: who.deviceId,
    animalId: input.animalId,
    ...(input.strawId === undefined ? {} : { strawId: input.strawId as Ulid }),
  });
  revalidatePath("/breeder");
  revalidatePath("/kiosk/office");
  refreshOffice();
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
  revalidatePath("/kiosk/office");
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

/* ------------------------------------------------------------------------
 * The office whiteboard. Anyone who can work the group can write on it.
 * ---------------------------------------------------------------------- */

async function signature(who: { actor: Actor; deviceId: string }): Promise<string | undefined> {
  if (who.actor.role === "breeder" && who.actor.breederLinkId !== undefined) {
    return breederLinkName(who.actor.propertyId, who.actor.breederLinkId as Ulid);
  }
  if (who.actor.role === "kiosk") return "Office";
  const found = await findUser(who.actor.id, new Date()).catch(() => undefined);
  return found?.user.name;
}

function refreshOffice() {
  revalidatePath("/breeder/office");
  revalidatePath("/kiosk/office");
  revalidatePath("/admin/business");
  // The board shows on Today too.
  revalidatePath("/admin");
}

export async function addOfficeNote(input: { body: string }): Promise<BreederActionResult> {
  const who = await breeder();
  if (who === undefined) return { ok: false, error: REFUSED };
  const result = await addNote(
    {
      propertyId: who.actor.propertyId,
      body: typeof input.body === "string" ? input.body : "",
      byName: await signature(who),
    },
    new Date(),
  );
  refreshOffice();
  return result.ok ? { ok: true } : { ok: false, error: result.reason };
}

export async function wipeOfficeNote(input: {
  id: string;
  undo?: boolean;
}): Promise<BreederActionResult> {
  const who = await breeder();
  if (who === undefined) return { ok: false, error: REFUSED };
  if (!isUlid(input.id)) return { ok: false, error: "That note is gone." };
  if (input.undo === true) await unwipeNote(who.actor.propertyId, input.id, new Date());
  // crud-guard: allow-unconfirmed — a wipe is a tombstone with Undo right after
  else await wipeNote(who.actor.propertyId, input.id, who.deviceId, new Date());
  refreshOffice();
  return { ok: true };
}

export async function pinOfficeNote(input: {
  id: string;
  pinned: boolean;
}): Promise<BreederActionResult> {
  const who = await breeder();
  if (who === undefined) return { ok: false, error: REFUSED };
  if (!isUlid(input.id)) return { ok: false, error: "That note is gone." };
  await pinNote(who.actor.propertyId, input.id, input.pinned === true, new Date());
  refreshOffice();
  return { ok: true };
}

/** A load of hay dropped off at the office, counted in bales. */
export async function logHayDelivery(input: {
  feedTypeId: string;
  quantity: number;
  vendorContactId?: string;
}): Promise<BreederActionResult> {
  const who = await breeder();
  if (who === undefined) return { ok: false, error: REFUSED };
  if (!isUlid(input.feedTypeId)) return { ok: false, error: "That feed is not on file." };
  if (input.vendorContactId !== undefined && !isUlid(input.vendorContactId)) {
    return { ok: false, error: "Pick who brought it from the list." };
  }
  const result = await logHay(
    {
      propertyId: who.actor.propertyId,
      deviceId: who.deviceId,
      feedTypeId: input.feedTypeId as Ulid,
      quantity: Number(input.quantity),
      ...(input.vendorContactId === undefined
        ? {}
        : { vendorContactId: input.vendorContactId as Ulid }),
    },
    new Date(),
  );
  refreshOffice();
  return result.ok ? { ok: true, id: result.id } : { ok: false, error: result.reason };
}

/** Undo for a load of hay just put in on the office screen. */
export async function undoHayDelivery(input: { id: string }): Promise<BreederActionResult> {
  const who = await breeder();
  if (who === undefined) return { ok: false, error: REFUSED };
  if (!isUlid(input.id)) return { ok: false, error: "That load is not on file." };
  // crud-guard: allow-unconfirmed — this is the Undo for a load put in a moment ago
  const result = await takeBackHay(
    { propertyId: who.actor.propertyId, deviceId: who.deviceId, id: input.id as Ulid },
    new Date(),
  );
  refreshOffice();
  return result.ok ? { ok: true } : { ok: false, error: result.reason };
}
