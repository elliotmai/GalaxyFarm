"use server";

import { revalidatePath } from "next/cache";

import { can, isUlid, type Actor, type Ulid } from "@galaxy-farm/core";

import { currentActor, signIn } from "@/lib/auth";
import { addBoardOwner, createBoardGroup, type GroupCaller } from "@/lib/board-groups";
import {
  breederLinkLive,
  breederLogHeat,
  breederMarkBred,
  breederPlanBull,
  breederTickFeeding,
  breederUndoBred,
  breederUndoHeat,
} from "@/lib/breeder-store";
import {
  addNote,
  breederLinkName,
  logHay,
  pinNote,
  saveInk,
  takeBackHay,
  unwipeNote,
  wipeNote,
} from "@/lib/office-store";
import { cleanInk } from "@/lib/office-ink";
import { isDeviceLive } from "@/lib/device-store";
import {
  countFeed as countFeedOnShelf,
  readTank,
  takeBackCount,
  takeBackReading,
  tickSitterChore,
} from "@/lib/simple-view";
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
}): Promise<BreederActionResult & { readonly drew?: boolean }> {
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
  // The id and the straw are what the confirmation's Undo hands back.
  return result.ok
    ? { ok: true, id: result.id, drew: result.drew === true }
    : { ok: false, error: result.reason };
}

/** The Undo on "marked bred": takes back a breeding marked a moment ago, and its straw. */
export async function undoBred(input: {
  breedingId: string;
  drew: boolean;
}): Promise<BreederActionResult> {
  const who = await breeder();
  if (who === undefined) return { ok: false, error: REFUSED };
  if (!isUlid(input.breedingId)) return { ok: false, error: "That breeding is not on file." };
  const result = await breederUndoBred({
    propertyId: who.actor.propertyId,
    deviceId: who.deviceId,
    by: who.actor.id,
    breedingId: input.breedingId,
    drew: input.drew === true,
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

/* ------------------------------------------------------------------------
 * Setting a group up (Eli, 2026-12-10): a new group, and who is coming to it
 * with how many head, what the farm does for them, and a note. The same
 * writers Hive's chatbot uses, so the group screen reads them as its own.
 * ---------------------------------------------------------------------- */

const GROUP_GONE = "That group is not open any more. Go back and pick it again.";
const PICK_AGAIN = "Pick the owner from the list again.";
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value : undefined;

const groupCaller = (who: { actor: Actor; deviceId: string }): GroupCaller => ({
  propertyId: who.actor.propertyId,
  deviceId: who.deviceId,
  from: who.actor.role === "kiosk" ? "the office tablet" : "the breeder's link",
});

function refreshGroups() {
  revalidatePath("/breeder");
  revalidatePath("/breeder/groups");
  revalidatePath("/kiosk/office");
}

export async function startGroup(input: {
  name: string;
  startsOn: string;
  notes?: string;
  /** One per open form, so a try again finds the group the first try started. */
  key?: string;
  at?: number;
}): Promise<BreederActionResult> {
  const who = await breeder();
  if (who === undefined) return { ok: false, error: REFUSED };
  const startsOn = text(input.startsOn) ?? "";
  if (!DAY.test(startsOn)) return { ok: false, error: "Pick the day the CIDRs go in." };
  // A slip of the year would put a group years off onto every screen.
  const days = (new Date(`${startsOn}T12:00:00Z`).getTime() - Date.now()) / 86_400_000;
  if (!(days > -31 && days < 367)) {
    return { ok: false, error: "That day is too far off. Pick one within the next year." };
  }
  const result = await createBoardGroup(
    groupCaller(who),
    {
      name: text(input.name) ?? "",
      startsOn,
      notes: text(input.notes),
      key: text(input.key),
      at: typeof input.at === "number" ? input.at : undefined,
    },
    new Date(),
  );
  refreshGroups();
  return result.ok ? { ok: true, id: result.group.id } : { ok: false, error: result.error };
}

/**
 * An owner coming to a group. Somebody already in it is changed, never added
 * twice: their head count is set to what is sent.
 */
export async function addGroupOwner(input: {
  groupId: string;
  /** A customer on file, or... */
  ownerId?: string;
  /** ...a new owner by name, with a phone if he has it. */
  ownerName?: string;
  phone?: string;
  head: number;
  service: string;
  ownerPullsCidrs?: boolean;
  droppedOffOn?: string;
  breedingOn?: string;
  site?: string;
  notes?: string;
  /** The form was showing the entry they already have in this group. */
  changing?: boolean;
}): Promise<
  BreederActionResult & {
    readonly owner?: string;
    readonly head?: number;
    /** They were in the group already, and this changed their entry. */
    readonly changed?: boolean;
  }
> {
  const who = await breeder();
  if (who === undefined) return { ok: false, error: REFUSED };
  if (!isUlid(input.groupId)) return { ok: false, error: GROUP_GONE };
  const ownerId = text(input.ownerId);
  if (ownerId !== undefined && !isUlid(ownerId)) return { ok: false, error: PICK_AGAIN };
  const head = Number(input.head);
  if (!Number.isInteger(head) || head < 1) {
    return { ok: false, error: "Say how many head they are bringing." };
  }
  const service = text(input.service);
  const result = await addBoardOwner(
    groupCaller(who),
    input.groupId,
    {
      ...(ownerId === undefined
        ? { ownerName: text(input.ownerName), phone: text(input.phone) }
        : { ownerId }),
      head,
      service,
      ...(service === "own_cidr" ? { ownerPullsCidrs: input.ownerPullsCidrs === true } : {}),
      ...(service === "on_site"
        ? { breedingOn: text(input.breedingOn), site: text(input.site) }
        : { droppedOffOn: text(input.droppedOffOn) }),
      notes: text(input.notes),
      // His form showed the note they had, so an emptied box means take it off.
      clearNotes: input.changing === true && text(input.notes) === undefined,
    },
    new Date(),
  );
  refreshGroups();
  if (!result.ok) {
    return {
      ok: false,
      error:
        result.code === "no_group"
          ? GROUP_GONE
          : result.code === "no_owner"
            ? PICK_AGAIN
            : result.code === "which_owner"
              ? "More than one customer has that name. Pick the right one from the list."
              : result.error,
    };
  }
  return {
    ok: true,
    id: result.dropOff.id,
    owner: result.owner.name,
    head: result.headCount,
    changed: !result.dropOff.new,
  };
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
  // The id is what the board's Undo wipes.
  return result.ok ? { ok: true, id: result.id } : { ok: false, error: result.reason };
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

/* ------------------------------------------------------------------------
 * The Simple view (build step 1b): his other two jobs, and the tank
 * ---------------------------------------------------------------------- */

function refreshSimple() {
  revalidatePath("/breeder");
  // The shed, the tank card and Today all read what these write.
  revalidatePath("/admin");
}

/** What is on the shelf right now, counted by whoever is standing there. */
export async function countFeed(input: {
  feedTypeId: string;
  quantity: number;
}): Promise<BreederActionResult> {
  const who = await breeder();
  if (who === undefined) return { ok: false, error: REFUSED };
  if (!isUlid(input.feedTypeId)) return { ok: false, error: "That feed is not on file." };
  const result = await countFeedOnShelf(
    {
      propertyId: who.actor.propertyId,
      deviceId: who.deviceId,
      feedTypeId: input.feedTypeId,
      // A number as sent, or nothing: a blank must not arrive as a count of zero.
      quantity: typeof input.quantity === "number" ? input.quantity : Number.NaN,
    },
    new Date(),
  );
  refreshSimple();
  return result.ok
    ? { ok: true, ...(result.id === undefined ? {} : { id: result.id }) }
    : { ok: false, error: result.reason };
}

/** The Undo on a count: the count just entered comes back off, and the one before it stands. */
export async function undoFeedCount(input: { id: string }): Promise<BreederActionResult> {
  const who = await breeder();
  if (who === undefined) return { ok: false, error: REFUSED };
  if (!isUlid(input.id)) return { ok: false, error: "That count is not on file." };
  const result = await takeBackCount(
    { propertyId: who.actor.propertyId, deviceId: who.deviceId, id: input.id },
    new Date(),
  );
  refreshSimple();
  return result.ok ? { ok: true } : { ok: false, error: result.reason };
}

/** The nitrogen level off the dipstick, so a "read the tank" notice can be answered here. */
export async function logTankReading(input: {
  tank: string;
  inches: number;
  frost: boolean;
}): Promise<BreederActionResult> {
  const who = await breeder();
  if (who === undefined) return { ok: false, error: REFUSED };
  if (typeof input.tank !== "string" || input.tank.length > 80) {
    return { ok: false, error: "That tank holds no straws now." };
  }
  const result = await readTank(
    {
      propertyId: who.actor.propertyId,
      deviceId: who.deviceId,
      tank: input.tank,
      inches: typeof input.inches === "number" ? input.inches : Number.NaN,
      frost: input.frost === true,
      readBy: await signature(who),
    },
    new Date(),
  );
  refreshSimple();
  revalidatePath("/kiosk/office");
  return result.ok
    ? { ok: true, ...(result.id === undefined ? {} : { id: result.id }) }
    : { ok: false, error: result.reason };
}

/** The Undo on a tank reading: the reading just entered comes back off. */
export async function undoTankReading(input: { id: string }): Promise<BreederActionResult> {
  const who = await breeder();
  if (who === undefined) return { ok: false, error: REFUSED };
  if (!isUlid(input.id)) return { ok: false, error: "That reading is not on file." };
  const result = await takeBackReading(
    { propertyId: who.actor.propertyId, deviceId: who.deviceId, id: input.id },
    new Date(),
  );
  refreshSimple();
  revalidatePath("/kiosk/office");
  return result.ok ? { ok: true } : { ok: false, error: result.reason };
}

/** A job on the house list, ticked while he is housesitting. */
export async function tickHouseChore(input: {
  id: string;
  done: boolean;
}): Promise<BreederActionResult> {
  const who = await breeder();
  if (who === undefined) return { ok: false, error: REFUSED };
  if (typeof input.id !== "string" || input.id.length === 0 || input.id.length > 200) {
    return { ok: false, error: "That job is not on today's list." };
  }
  const result = await tickSitterChore(
    {
      propertyId: who.actor.propertyId,
      actorId: who.actor.id,
      deviceId: who.deviceId,
      id: input.id,
      done: input.done === true,
    },
    new Date(),
  );
  refreshSimple();
  revalidatePath("/sitter");
  return result.ok ? { ok: true } : { ok: false, error: result.reason };
}

/** The whole drawing on the whiteboard, replaced. Saved behind the pen, so it is quiet. */
export async function saveOfficeInk(input: { strokes: unknown }): Promise<BreederActionResult> {
  const who = await breeder();
  if (who === undefined) return { ok: false, error: REFUSED };
  const strokes = cleanInk(input.strokes);
  if (strokes === undefined) return { ok: false, error: "That drawing is too big to keep." };
  await saveInk(who.actor.propertyId, strokes, new Date());
  return { ok: true };
}
