"use server";

import { revalidatePath } from "next/cache";

import { can, isUlid, type Ulid } from "@galaxy-farm/core";

import { currentActor, signOut } from "@/lib/auth";
import { isDeviceLive, revokeDevice } from "@/lib/device-store";
import { forgetDeviceToken } from "@/lib/kiosk-session";
import {
  logEggsForKiosk,
  logMachineForKiosk,
  moveAnimalForKiosk,
  removeEggLogForKiosk,
  setBarnStepForKiosk,
  type LogEggsInput,
} from "@/lib/kiosk-store";
import { tapTime, tooOldToSend } from "@/lib/kiosk-limits";
import { requestTimeZone } from "@/lib/request-time-zone";
import { tickChore } from "@/lib/sitter-store";

/**
 * The kiosk surface's server actions (spec §4.4).
 *
 * Every one of these re-checks its own capability, for the reason every other
 * action file in this app repeats: a server action is a POST endpoint with a
 * generated name, and a barn screen is an unattended machine anybody can send
 * a request from. Nothing here trusts that `/kiosk`'s UI only shows what the
 * screen's role allows.
 */

export type KioskResult =
  | {
      readonly ok: true;
      /** The record just written, when it can be taken back. */ readonly id?: string;
    }
  | {
      readonly ok: false;
      readonly error: string;
      /**
       * The farm's records did not answer, so nothing was decided: the same
       * tap can be sent again. A screen holding taps made with no signal
       * keeps this one and waits (`kept-taps.tsx`).
       */
      readonly again?: true;
    };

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
    return {
      ok: false,
      error: "Could not reach the farm's records. Try again in a moment.",
      again: true,
    };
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
  /** When it was tapped, for a tick kept with no signal and sent later (`tapTime`). */
  readonly at?: string | undefined;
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
    at: tapTime(input.at, now),
    done: input.done,
    deviceId: actor.deviceId ?? `kiosk-surface:${actor.id}`,
    timeZone: await requestTimeZone(),
  });

  if (!result.ok) return { ok: false, error: result.reason };

  revalidatePath("/kiosk/chores");
  revalidatePath("/kiosk/housesitter");
  // The stored row: what the tick's Undo un-ticks, whatever the row was derived from.
  return { ok: true, id: result.taskId };
}

export async function logKioskEggs(input: {
  readonly flockId?: Ulid | undefined;
  readonly count?: number | undefined;
  /**
   * The collection's own id, made on the screen, so a count sent twice is one
   * collection: a tap kept with no signal is sent again until it is answered.
   */
  readonly id?: string | undefined;
  /** When it was counted, for a count kept with no signal (`tapTime`). */
  readonly at?: string | undefined;
}): Promise<KioskResult> {
  const actor = await kioskActor();
  if (actor === undefined) return { ok: false, error: "Not signed in to this screen." };
  if (input.id !== undefined && !isUlid(input.id)) {
    return { ok: false, error: "That collection could not be read." };
  }

  return orUnreachable(async () => {
    const now = new Date();
    const entry: LogEggsInput = {
      ...(input.flockId === undefined ? {} : { flockId: input.flockId }),
      ...(input.count === undefined ? {} : { count: input.count }),
      ...(input.id === undefined ? {} : { id: input.id as Ulid }),
      collectedOn: tapTime(input.at, now),
    };
    const outcome = await logEggsForKiosk(actor, entry, now);
    if (!outcome.ok) return { ok: false, error: outcome.reason };

    revalidatePath("/kiosk/eggs");
    return { ok: true, id: outcome.id };
  }, "eggs");
}

/**
 * A fill-up or a meter reading from the Machines board (`equipment.log`).
 * Both ids are made on the screen, so a tap kept with no signal and sent
 * again is still one fill-up and one reading.
 */
export async function logKioskMachine(input: {
  readonly equipmentId: string;
  readonly gallons?: number | undefined;
  readonly meter?: number | undefined;
  readonly fuelId?: string | undefined;
  readonly meterId?: string | undefined;
  /** When it was tapped, for one kept with no signal (`tapTime`). */
  readonly at?: string | undefined;
}): Promise<KioskResult> {
  const actor = await kioskActor();
  if (actor === undefined) return { ok: false, error: "Not signed in to this screen." };
  const equipmentId = asUlid(input.equipmentId);
  if (equipmentId === undefined) return { ok: false, error: "That machine is not on this farm." };
  if (
    (input.fuelId !== undefined && !isUlid(input.fuelId)) ||
    (input.meterId !== undefined && !isUlid(input.meterId))
  ) {
    return { ok: false, error: "That entry could not be read." };
  }
  const number = (value: unknown) => (typeof value === "number" ? value : undefined);

  return orUnreachable(async () => {
    const now = new Date();
    const at = tapTime(input.at, now);
    const outcome = await logMachineForKiosk(
      actor,
      {
        equipmentId,
        gallons: number(input.gallons),
        meter: number(input.meter),
        fuelId: asUlid(input.fuelId),
        meterId: asUlid(input.meterId),
        late: at.getTime() !== now.getTime(),
      },
      at,
    );
    if (!outcome.ok) return { ok: false, error: outcome.reason };
    revalidatePath("/kiosk/machines");
    return { ok: true };
  }, "machines");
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
  /** When it was tapped, for a move kept with no signal and sent later (`tapTime`). */
  readonly at?: string | undefined;
}): Promise<KioskResult> {
  const actor = await kioskActor();
  if (actor === undefined) return { ok: false, error: "Not signed in to this screen." };
  if (!isUlid(input.animalId) || !isUlid(input.zoneId)) {
    return { ok: false, error: "That is not a real animal or pen." };
  }

  return orUnreachable(async () => {
    const now = new Date();
    if (tooOldToSend(input.at, now)) {
      return {
        ok: false,
        error: "It was tapped more than a week ago. Move her again if it still stands.",
      };
    }
    const at = tapTime(input.at, now);
    const outcome = await moveAnimalForKiosk(
      actor,
      {
        animalId: input.animalId as Ulid,
        zoneId: input.zoneId as Ulid,
        // Only a kept tap says when it was made: any move since then stands.
        ...(input.at === undefined ? {} : { late: true }),
      },
      at,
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
 * A screen taking itself out of service (spec §4.5: revoking a device is an
 * Elevated, irreversible non-delete). Self-service rather than routed through
 * `devices.manage`, because the authority to do this is standing in front of
 * the screen, not a capability on the session: the same reasoning that lets a
 * kiosk log eggs without `records.write`. No PIN (the owner, 2026-12-10): the
 * screen asks "are you sure", and pairing again undoes it.
 */
export async function unpairThisDevice(): Promise<KioskResult> {
  const actor = await currentActor();
  if (actor === undefined || actor.role !== "kiosk" || actor.deviceId === undefined) {
    return { ok: false, error: "This is not a paired screen." };
  }

  // The write half of the Elevated confirmation kiosk-home.tsx's UnpairButton
  // already asked.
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
