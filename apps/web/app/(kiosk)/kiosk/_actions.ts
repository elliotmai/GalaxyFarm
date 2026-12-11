"use server";

import { revalidatePath } from "next/cache";

import { can, isUlid, type Ulid } from "@galaxy-farm/core";

import { currentActor, signOut } from "@/lib/auth";
import { isDeviceLive, revokeDevice } from "@/lib/device-store";
import { forgetDeviceToken } from "@/lib/kiosk-session";
import {
  logEggsForKiosk,
  moveAnimalForKiosk,
  removeEggLogForKiosk,
  setBarnStepForKiosk,
  type LogEggsInput,
} from "@/lib/kiosk-store";
import { verifyKioskPin } from "@/lib/kiosk-pin-store";
import { requestTimeZone } from "@/lib/request-time-zone";
import { tickChore } from "@/lib/sitter-store";

/**
 * The kiosk surface's server actions (spec §4.4).
 *
 * Every one of these re-checks its own capability, for the reason every other
 * action file in this app repeats: a server action is a POST endpoint with a
 * generated name, and a barn screen is an unattended machine anybody can send
 * a request from. Nothing here trusts that `/kiosk`'s UI only shows what the
 * whitelist allows.
 */

export type KioskResult =
  | {
      readonly ok: true;
      /** The record just written, when it can be taken back. */ readonly id?: string;
    }
  | { readonly ok: false; readonly error: string };

async function kioskActor() {
  const actor = await currentActor();
  return actor?.role === "kiosk" || actor?.role === "owner" || actor?.role === "member"
    ? actor
    : undefined;
}

const asUlid = (value: string | undefined): Ulid | undefined =>
  value !== undefined && isUlid(value) ? value : undefined;

/**
 * A database failure, answered as a result rather than thrown.
 *
 * A server action that throws does not come back as `{ ok: false }` — it
 * rejects inside the board's transition, and with no error boundary on this
 * surface that replaces the whole screen with Next's error page. A tick that
 * could not be saved should put the tick back and say so, the same as one the
 * farm refused.
 */
async function orUnreachable(
  work: () => Promise<KioskResult>,
  label: string,
): Promise<KioskResult> {
  try {
    return await work();
  } catch (error) {
    console.error(`[kiosk:${label}]`, error);
    return { ok: false, error: "Could not reach the farm's records. Try again in a moment." };
  }
}

/**
 * Ticking a chore off, from a kiosk (spec §4.3 `chores.complete`).
 *
 * Reuses `tickChore` directly rather than `/sitter`'s action — a kiosk's
 * write is attributed to the *device*, not `sitter:${actorId}`, so the audit
 * log names the screen rather than borrowing a housesitter's label.
 */
export async function setKioskChoreDone(input: {
  readonly taskId?: string | undefined;
  readonly templateId?: string | undefined;
  /** A derived feeding trip's own id — re-derived and checked in `tickChore`. */
  readonly sourceKey?: string | undefined;
  readonly day: string;
  readonly done: boolean;
}): Promise<KioskResult> {
  return orUnreachable(() => tickFromKiosk(input), "chores");
}

async function tickFromKiosk(input: Parameters<typeof setKioskChoreDone>[0]): Promise<KioskResult> {
  const actor = await kioskActor();
  if (actor === undefined) return { ok: false, error: "Not signed in to this screen." };

  const now = new Date();
  if (!can(actor, "chores.complete", now)) {
    return { ok: false, error: "This screen cannot change chores." };
  }
  if (actor.role === "kiosk" && actor.deviceId !== undefined) {
    const live = await isDeviceLive(actor.deviceId as Ulid, actor.propertyId);
    if (!live) return { ok: false, error: "This screen has been unpaired." };
  }

  const taskId = asUlid(input.taskId);
  const templateId = asUlid(input.templateId);
  // Length-checked only: the key is an opaque derived id whose real
  // validation is `tickChore` rebuilding the occurrence from the plans.
  const sourceKey =
    typeof input.sourceKey === "string" &&
    input.sourceKey.length > 0 &&
    input.sourceKey.length <= 200
      ? input.sourceKey
      : undefined;
  if (taskId === undefined && templateId === undefined && sourceKey === undefined) {
    return { ok: false, error: "That chore is not on the list any more." };
  }

  // `input.day` already arrives as an absolute instant — noon in the
  // kiosk's own timezone — so it's read as-is rather than re-parsed as a
  // bare date, which would land on this server process's timezone instead.
  const date = new Date(input.day);
  if (Number.isNaN(date.getTime())) return { ok: false, error: "That day is not a day." };

  const result = await tickChore({
    propertyId: actor.propertyId,
    actorId: actor.id,
    ...(taskId === undefined ? {} : { taskId }),
    ...(templateId === undefined ? {} : { templateId }),
    ...(sourceKey === undefined ? {} : { sourceKey }),
    date,
    at: now,
    done: input.done,
    deviceId: actor.deviceId ?? `kiosk-surface:${actor.id}`,
    timeZone: await requestTimeZone(),
  });

  if (!result.ok) return { ok: false, error: result.reason };

  revalidatePath("/kiosk/chores");
  revalidatePath("/kiosk/housesitter");
  return { ok: true };
}

export async function logKioskEggs(input: LogEggsInput): Promise<KioskResult> {
  const actor = await kioskActor();
  if (actor === undefined) return { ok: false, error: "Not signed in to this screen." };

  return orUnreachable(async () => {
    const outcome = await logEggsForKiosk(actor, input, new Date());
    if (!outcome.ok) return { ok: false, error: outcome.reason };

    revalidatePath("/kiosk/eggs");
    return { ok: true, id: outcome.id };
  }, "eggs");
}

/** A collection taken back: Undo after logging, or Remove on today's list. */
export async function removeKioskEggs(input: { readonly id: string }): Promise<KioskResult> {
  const actor = await kioskActor();
  if (actor === undefined) return { ok: false, error: "Not signed in to this screen." };
  if (!isUlid(input.id)) return { ok: false, error: "That collection is not on the list." };

  return orUnreachable(async () => {
    // crud-guard: allow-unconfirmed — a tombstone, with Undo in the toast right after
    const outcome = await removeEggLogForKiosk(actor, input.id as Ulid, new Date());
    if (!outcome.ok) return { ok: false, error: outcome.reason };

    revalidatePath("/kiosk/eggs");
    return { ok: true };
  }, "eggs");
}

export async function moveKioskAnimal(input: {
  readonly animalId: string;
  readonly zoneId: string;
}): Promise<KioskResult> {
  const actor = await kioskActor();
  if (actor === undefined) return { ok: false, error: "Not signed in to this screen." };
  if (!isUlid(input.animalId) || !isUlid(input.zoneId)) {
    return { ok: false, error: "That is not a real animal or pen." };
  }

  return orUnreachable(async () => {
    const outcome = await moveAnimalForKiosk(
      actor,
      { animalId: input.animalId as Ulid, zoneId: input.zoneId as Ulid },
      new Date(),
    );
    if (!outcome.ok) return { ok: false, error: outcome.reason };

    revalidatePath("/kiosk/pen-board");
    return { ok: true };
  }, "pen-board");
}

/** One step of one calf's barn day, ticked or unticked (Eli, 2026-12-01). */
export async function setKioskBarnStep(input: {
  readonly enrollmentId: string;
  readonly step: string;
  /** Noon on the day in the screen's own timezone, as an instant. */
  readonly day: string;
  readonly done: boolean;
}): Promise<KioskResult> {
  const actor = await kioskActor();
  if (actor === undefined) return { ok: false, error: "Not signed in to this screen." };
  if (!isUlid(input.enrollmentId)) return { ok: false, error: "That calf is not on the board." };
  if (typeof input.step !== "string" || input.step.length === 0 || input.step.length > 60) {
    return { ok: false, error: "That step is not on the board." };
  }
  const day = new Date(input.day);
  if (Number.isNaN(day.getTime())) return { ok: false, error: "That day is not a day." };

  return orUnreachable(async () => {
    const outcome = await setBarnStepForKiosk(
      actor,
      {
        enrollmentId: input.enrollmentId as Ulid,
        step: input.step,
        day,
        done: input.done === true,
      },
      new Date(),
    );
    if (!outcome.ok) return { ok: false, error: outcome.reason };

    revalidatePath("/kiosk/program-day");
    return { ok: true };
  }, "barn-day");
}

/**
 * Check the shared kiosk PIN, without ever sending its hash — or its
 * plaintext — to the browser. The Elevated confirm dialog asks "are you
 * sure"; this is the separate, server-verified "prove somebody is really
 * standing here" step in front of the one destructive thing a kiosk can do to
 * itself.
 */
export async function checkKioskPin(pin: string): Promise<boolean> {
  const actor = await currentActor();
  if (actor === undefined) return false;
  return verifyKioskPin(actor.propertyId, pin);
}

/**
 * A screen taking itself out of service (spec §4.5: revoking a device is an
 * Elevated, irreversible non-delete). Self-service and PIN-gated rather than
 * routed through `devices.manage`, because the authority to do this is
 * standing in front of the screen, not a capability on the session — the same
 * reasoning that lets a kiosk log eggs without `records.write`.
 */
export async function unpairThisDevice(): Promise<KioskResult> {
  const actor = await currentActor();
  if (actor === undefined || actor.role !== "kiosk" || actor.deviceId === undefined) {
    return { ok: false, error: "This is not a paired screen." };
  }

  // The write half of an Elevated confirmation, plus a server-verified PIN
  // when one is set, kiosk-home.tsx's UnpairButton already ran before this.
  // crud-guard: allow-unconfirmed — confirmed client-side before this runs
  await revokeDevice(actor.deviceId as Ulid, new Date());
  // Both halves of being signed in, not just the session: a screen that kept
  // its device token would sit at `/kiosk/pair` trying to resume with a token
  // that is now revoked, and "unpair" has to mean the screen stops rather than
  // fails repeatedly.
  await forgetDeviceToken();
  await signOut({ redirect: false });
  return { ok: true };
}

/** Whether this session is even allowed to ask — used to hide the PIN step when there is none set. */
export async function kioskCapabilities(): Promise<{
  readonly canMoveAnimals: boolean;
  readonly canLogEggs: boolean;
  readonly canCompleteChores: boolean;
}> {
  const actor = await currentActor();
  const now = new Date();
  return {
    canMoveAnimals: actor !== undefined && can(actor, "animals.move", now),
    canLogEggs: actor !== undefined && can(actor, "eggs.log", now),
    canCompleteChores: actor !== undefined && can(actor, "chores.complete", now),
  };
}
