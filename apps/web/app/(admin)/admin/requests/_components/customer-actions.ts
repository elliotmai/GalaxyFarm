"use server";

import { revalidatePath } from "next/cache";

import { can, isUlid, type Ulid } from "@galaxy-farm/core";
import type { GroupService, SemenSource } from "@galaxy-farm/module-cattle";

import { farmContact } from "@/lib/account-store";
import { currentActor } from "@/lib/auth";
import { addCustomerByHand, addToGroup } from "@/lib/customer-flow-store";
import {
  calfFromForm,
  cattleFromForm,
  removeOwnerCow,
  saveOwnerCow,
  type CattleForm,
} from "@/lib/owner-cattle-store";
import { mergeOwners } from "@/lib/portal-store";
import { logContact, setRequestService, turnAwayRequest } from "@/lib/request-store";
import {
  CONTACT_METHODS,
  SERVICE_KINDS,
  groupServiceOf,
  type ContactMethod,
  type ServiceKind,
} from "@/lib/service-requests";

/**
 * Getting in touch with customers, turning them away and putting them in a
 * group, from `/admin/requests`. Every input is checked here, whatever the
 * browser sent.
 */

type Outcome =
  | { readonly ok: true; readonly id?: string | undefined; readonly note?: string | undefined }
  | { readonly ok: false; readonly error: string };

const NOT_ALLOWED: Outcome = { ok: false, error: "Only the farm's owner or members can do this." };
const GONE: Outcome = { ok: false, error: "That ask is no longer open." };

async function worker() {
  const actor = await currentActor();
  const now = new Date();
  return actor !== undefined && can(actor, "records.write", now) ? actor : undefined;
}

function done(): Outcome {
  revalidatePath("/admin/requests");
  revalidatePath("/account");
  return { ok: true };
}

/** yyyy-mm-dd from a date field, as noon so no time zone moves the day. */
function day(value: string): Date | undefined {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00Z`) : undefined;
}

export async function recordContact(input: {
  readonly requestId: string;
  readonly method: string;
  readonly reached: boolean;
  /** yyyy-mm-dd, or empty for now. */
  readonly on: string;
  readonly note: string;
}): Promise<Outcome> {
  const actor = await worker();
  if (actor === undefined) return NOT_ALLOWED;
  if (!isUlid(input.requestId)) return GONE;
  if (!(CONTACT_METHODS as readonly string[]).includes(input.method)) {
    return { ok: false, error: "Say how you got in touch." };
  }
  const now = new Date();
  const at = input.on === "" ? now : day(input.on);
  if (at === undefined || at.getTime() > now.getTime() + 24 * 60 * 60 * 1000) {
    return { ok: false, error: "That day did not read right." };
  }
  const saved = await logContact(
    {
      propertyId: actor.propertyId,
      requestId: input.requestId as Ulid,
      byUserId: actor.id,
      method: input.method as ContactMethod,
      reached: Boolean(input.reached),
      at,
      note: String(input.note ?? ""),
    },
    now,
  );
  return saved ? done() : GONE;
}

/** The farm changes what a breeding ask is for, after the customer sent it (decision 60). */
export async function setAskService(requestId: string, service: string): Promise<Outcome> {
  const actor = await worker();
  if (actor === undefined) return NOT_ALLOWED;
  if (!isUlid(requestId)) return GONE;
  const chosen = groupServiceOf(service);
  if (chosen === undefined) return { ok: false, error: "Choose what the farm does for them." };
  const saved = await setRequestService(
    { propertyId: actor.propertyId, id: requestId as Ulid, service: chosen },
    new Date(),
  );
  return saved ? done() : GONE;
}

export async function turnAway(requestId: string, reply: string): Promise<Outcome> {
  const actor = await worker();
  if (actor === undefined) return NOT_ALLOWED;
  if (!isUlid(requestId)) return GONE;
  const text = String(reply).trim().slice(0, 2000);
  if (text === "") return { ok: false, error: "Say why, so they know where they stand." };
  // crud-guard: allow-unconfirmed — the screen asks before calling this.
  const saved = await turnAwayRequest(
    { propertyId: actor.propertyId, id: requestId as Ulid, reply: text },
    new Date(),
  );
  return saved ? done() : GONE;
}

export async function putInGroup(input: {
  readonly requestId: string;
  readonly groupId: string;
  readonly service: string;
  readonly ownerPullsCidrs: boolean;
  readonly cows: readonly {
    readonly animalId: string;
    readonly sireName: string;
    readonly semenSource: string;
    readonly semenInventoryId: string;
    readonly calfId: string;
  }[];
  readonly head: number;
  readonly droppedOffOn: string;
  readonly pickUpOn: string;
  readonly breedingOn: string;
  readonly site: string;
  readonly reply: string;
}): Promise<Outcome> {
  const actor = await worker();
  if (actor === undefined) return NOT_ALLOWED;
  if (!isUlid(input.requestId)) return GONE;
  if (!isUlid(input.groupId)) return { ok: false, error: "Choose a group." };
  const cows = Array.isArray(input.cows) ? input.cows.slice(0, 200) : [];
  if (cows.some((cow) => !isUlid(cow.animalId) || (cow.calfId !== "" && !isUlid(cow.calfId)))) {
    return { ok: false, error: "Those cows are not all theirs." };
  }
  const service = String(input.service) as GroupService;
  const droppedOffOn = day(input.droppedOffOn) ?? day(input.breedingOn);
  if (droppedOffOn === undefined) return { ok: false, error: "Give the drop-off day." };
  const saved = await addToGroup(
    {
      propertyId: actor.propertyId,
      actorId: actor.id,
      requestId: input.requestId as Ulid,
      groupId: input.groupId as Ulid,
      service,
      ownerPullsCidrs: Boolean(input.ownerPullsCidrs),
      cows: cows.map((cow) => ({
        animalId: cow.animalId as Ulid,
        ...(cow.sireName.trim() === "" ? {} : { sireName: cow.sireName.trim().slice(0, 120) }),
        ...(cow.semenSource === "" ? {} : { semenSource: cow.semenSource as SemenSource }),
        ...(isUlid(cow.semenInventoryId) ? { semenInventoryId: cow.semenInventoryId as Ulid } : {}),
        ...(cow.calfId === "" ? {} : { calfId: cow.calfId as Ulid }),
      })),
      expectedHead: Number.isFinite(Number(input.head))
        ? Math.max(0, Math.round(Number(input.head)))
        : undefined,
      droppedOffOn,
      pickUpOn: day(input.pickUpOn),
      breedingOn: day(input.breedingOn),
      site: String(input.site ?? "").slice(0, 500),
      reply: String(input.reply ?? "").slice(0, 2000),
    },
    new Date(),
  );
  return saved.ok ? done() : saved;
}

export async function mergeOwner(from: string, into: string): Promise<Outcome> {
  const actor = await currentActor();
  const now = new Date();
  if (actor === undefined || !can(actor, "users.manage", now)) {
    return { ok: false, error: "Only the farm's owner can merge people." };
  }
  if (!isUlid(from) || !isUlid(into)) return { ok: false, error: "One of those owners is gone." };
  // crud-guard: allow-unconfirmed — the screen asks before calling this.
  const result = await mergeOwners(
    { propertyId: actor.propertyId, from: from as Ulid, into: into as Ulid, actorId: actor.id },
    now,
  );
  return result.ok ? done() : result;
}

/**
 * A customer who has no account, added by the farm with their first ask.
 * Usually the farm has already talked to them, so that is logged as well.
 */
export async function addCustomer(input: {
  readonly name: string;
  readonly phone: string;
  readonly email: string;
  readonly kind: string;
  readonly headCount: string;
  /** yyyy-mm-dd, or empty. */
  readonly preferredOn: string;
  readonly notes: string;
  /** How the farm talked to them, or empty when it has not yet. */
  readonly talkedBy: string;
  readonly talkNote: string;
}): Promise<Outcome> {
  const actor = await worker();
  if (actor === undefined) return NOT_ALLOWED;
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  const kind = text(input.kind);
  if (!(SERVICE_KINDS as readonly string[]).includes(kind)) {
    return { ok: false, error: "Choose what they need." };
  }
  const preferredOn = text(input.preferredOn);
  const preferred = preferredOn === "" ? undefined : day(preferredOn);
  if (preferredOn !== "" && preferred === undefined) {
    return { ok: false, error: "That start date did not read right." };
  }
  const talkedBy = text(input.talkedBy);
  if (talkedBy !== "" && !(CONTACT_METHODS as readonly string[]).includes(talkedBy)) {
    return { ok: false, error: "Say how you talked to them." };
  }
  const now = new Date();
  const result = await addCustomerByHand(
    {
      propertyId: actor.propertyId,
      actorId: actor.id,
      name: text(input.name).slice(0, 200),
      phone: text(input.phone).slice(0, 40),
      email: text(input.email).slice(0, 200),
      ask: {
        kind: kind as ServiceKind,
        headCount: Number(text(input.headCount)),
        preferredOn: preferred,
        notes: text(input.notes).slice(0, 2000),
      },
      talked:
        talkedBy === ""
          ? undefined
          : {
              method: talkedBy as ContactMethod,
              at: now,
              note: text(input.talkNote).slice(0, 2000),
            },
    },
    now,
  );
  if (!result.ok) return result;
  done();
  return {
    ok: true,
    id: result.ownerId,
    ...(result.existing ? { note: "Already on file, so the ask went to them." } : {}),
  };
}

async function customerOwner(ownerId: string) {
  const actor = await worker();
  if (actor === undefined || !isUlid(ownerId)) return undefined;
  const owner = await farmContact(actor.propertyId, ownerId as Ulid);
  return owner === undefined ? undefined : { actor, ownerId: ownerId as Ulid };
}

/** The farm adds or changes a cow for a customer, until she arrives. */
export async function saveCustomerCow(input: {
  readonly ownerId: string;
  readonly id?: string | undefined;
  readonly cow: CattleForm;
  readonly calf?: (CattleForm & { readonly sex: string }) | null | undefined;
}): Promise<Outcome> {
  const who = await customerOwner(input.ownerId);
  if (who === undefined) return NOT_ALLOWED;
  if (input.id !== undefined && !isUlid(input.id)) {
    return { ok: false, error: "That cow is not theirs." };
  }
  const result = await saveOwnerCow(
    {
      propertyId: who.actor.propertyId,
      ownerId: who.ownerId,
      userId: who.actor.id,
      by: "farm",
      ...(input.id === undefined ? {} : { id: input.id as Ulid }),
      cow: cattleFromForm(input.cow),
      calf: calfFromForm(input.calf),
    },
    new Date(),
  );
  if (!result.ok) return result;
  done();
  return { ok: true, id: result.id };
}

export async function removeCustomerCow(ownerId: string, id: string): Promise<Outcome> {
  const who = await customerOwner(ownerId);
  if (who === undefined) return NOT_ALLOWED;
  if (!isUlid(id)) return { ok: false, error: "That cow is not theirs." };
  // crud-guard: allow-unconfirmed — the form asks before calling this.
  const result = await removeOwnerCow(
    {
      propertyId: who.actor.propertyId,
      ownerId: who.ownerId,
      userId: who.actor.id,
      by: "farm",
      id: id as Ulid,
    },
    new Date(),
  );
  return result.ok ? done() : result;
}
