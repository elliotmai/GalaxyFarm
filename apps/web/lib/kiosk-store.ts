import {
  can,
  diff,
  encodeUlid,
  livesInHouse,
  moveRefusal,
  moveToZone,
  openAssignments,
  softDelete,
  systemClock,
  type Actor,
  type Animal,
  type FieldValue,
  type Ulid,
  type Zone,
  type ZoneAssignment,
} from "@galaxy-farm/core";
import { repositoryFor, type Database } from "@galaxy-farm/infra-db";
import {
  withCalvesAtFoot,
  type CalvingRecord,
  type CattleProfile,
} from "@galaxy-farm/module-cattle";
import {
  barnDayKey,
  barnStepsFor,
  type ProgramEnrollment,
  type TrainingLog,
} from "@galaxy-farm/module-business";
import type { EggBreakdown, EggLog } from "@galaxy-farm/module-poultry";
import {
  fuelLogSchema,
  latestReading,
  meterKindFor,
  meterReadingSchema,
  type Equipment,
  type FuelLog,
  type MeterReading,
} from "@galaxy-farm/module-equipment";

import { database } from "@/lib/credential-store";
import { MAX_KIOSK_EGG_COUNT } from "@/lib/kiosk-limits";
import { isDeviceLive } from "@/lib/device-store";
import { applyPushAndMark } from "@/lib/change-stamp";

/**
 * What a kiosk's browser is allowed to write (spec §4.4, §4.3).
 *
 * The boards' own taps — `chores.complete`, `eggs.log`, `animals.move`,
 * `equipment.log` — each get a narrow server-side function that checks its own
 * capability and writes through `applyPush` directly, the same door
 * `tickChore` already uses for a housesitter. They work on a screen locked to
 * one board, which `/api/sync/push` refuses, and a tap made with no signal is
 * kept and sent as one call (`kept-taps.tsx`). Everything else an unlocked
 * screen records goes through the farm app and the ordinary outbox (the
 * owner, 2026-12-14). Chores reuse `tickChore` itself; this file holds the rest.
 *
 * Every write is attributed to the *device*, not to whoever is standing there.
 * Nobody signs a name at a barn screen, and the audit log would be guessing if
 * it pretended otherwise — `deviceId` on the `Actor` is exactly what a paired
 * kiosk carries for this.
 */

export type KioskActionOutcome =
  { readonly ok: true } | { readonly ok: false; readonly reason: string };

/** A logged collection answers with its id, so the screen can offer to take it back. */
export type EggLogOutcome =
  { readonly ok: true; readonly id: Ulid } | { readonly ok: false; readonly reason: string };

function refused(reason: string): { readonly ok: false; readonly reason: string } {
  return { ok: false, reason };
}

/**
 * A revoked screen has to stop writing as promptly as it stops pulling.
 * `can()` only reads the role on a stateless JWT (spec §4.3) and knows
 * nothing about a device row being revoked out from under a still-valid
 * session, so every write path here checks Postgres directly rather than
 * trusting the token. An owner or member acting on `/kiosk` as themselves has
 * no `deviceId` and skips this — there is no device row for them to revoke.
 */
async function assertLiveDevice(actor: Actor, db: Database): Promise<boolean> {
  if (actor.role !== "kiosk" || actor.deviceId === undefined) return true;
  return isDeviceLive(actor.deviceId as Ulid, actor.propertyId, db);
}

export interface LogEggsInput {
  readonly flockId?: Ulid | undefined;
  readonly zoneId?: Ulid | undefined;
  readonly breakdown?: readonly EggBreakdown[] | undefined;
  /** How many were collected. Wins over the breakdown's sum when both are given. */
  readonly count?: number | undefined;
  /**
   * The collection's id, when the screen made one. A count that arrives twice
   * under one id is one collection (a tap kept with no signal is sent again
   * until it is answered).
   */
  readonly id?: Ulid | undefined;
  /** When they were collected, when that is not the moment this arrives. */
  readonly collectedOn?: Date | undefined;
}

/**
 * One collection logged from a kiosk (spec §4.4, §5.4) — a count, or one tap of +1.
 *
 * Always a fresh row, never a read-modify-write of today's total. Two taps a
 * second apart — the ordinary case, someone collecting a basketful — are two
 * independent creates, so there is nothing to race and nothing for one tap to
 * clobber if the other is still in flight on a slow connection.
 */
export async function logEggsForKiosk(
  actor: Actor,
  input: LogEggsInput,
  at: Date,
  db: Database = database(),
): Promise<EggLogOutcome> {
  if (!can(actor, "eggs.log", at)) return refused("This screen cannot log eggs.");
  if (!(await assertLiveDevice(actor, db))) return refused("This screen has been unpaired.");

  // A real paired screen gets its own id; an owner or member using `/kiosk` on
  // their own phone has none, and is attributed by their own id instead — the
  // same fallback `tickChore` uses for a housesitter with no device of theirs.
  const deviceId = actor.deviceId ?? `kiosk-surface:${actor.id}`;
  return recordEggLog(actor.propertyId, deviceId, input, at, db);
}

/**
 * The egg-log write itself, for anything that has already decided the caller
 * may log eggs: the kiosk above, and the board API's egg count (Hive's fridge
 * board), which is attributed to its token the way a kiosk is to its device.
 */
export async function recordEggLog(
  propertyId: Ulid,
  deviceId: string,
  input: LogEggsInput,
  at: Date,
  db: Database = database(),
): Promise<EggLogOutcome> {
  if (
    input.count !== undefined &&
    (!Number.isInteger(input.count) || input.count < 1 || input.count > MAX_KIOSK_EGG_COUNT)
  ) {
    return refused(`Log between 1 and ${MAX_KIOSK_EGG_COUNT} eggs.`);
  }

  const breakdown = input.count === undefined ? (input.breakdown ?? []) : [];
  const total = input.count ?? (breakdown.reduce((sum, row) => sum + row.count, 0) || 1);
  const id = input.id ?? (encodeUlid(at.getTime()) as Ulid);
  const collectedOn = input.collectedOn ?? at;

  if (input.id !== undefined) {
    // Already here: this is the same count arriving again, and the first one
    // stands, removed or not.
    const first = await repositoryFor<EggLog>(db, "eggLogs").findById(id);
    if (first !== undefined) {
      return first.propertyId === propertyId
        ? { ok: true, id }
        : refused("That collection could not be read.");
    }
  }

  const fields: EggLog = {
    id,
    propertyId,
    createdAt: at,
    updatedAt: at,
    collectedOn,
    total,
    breakdown,
    ...(input.flockId === undefined ? {} : { flockId: input.flockId }),
    ...(input.zoneId === undefined ? {} : { zoneId: input.zoneId }),
  };

  const outcome = await push(
    db,
    propertyId,
    deviceId,
    "eggLogs",
    id,
    "create",
    {},
    fields as unknown as Record<string, FieldValue>,
  );
  return outcome.ok ? { ok: true, id } : outcome;
}

/** How long a collection can be taken off the list from a kiosk. */
const EGG_REMOVE_MS = 24 * 3600_000;

/**
 * A collection taken back at the egg board (audit E6): the Undo after "Log 7
 * eggs", and "Remove" on today's list. A tombstone like every other delete, so
 * the owner can still restore it. Only a collection from the last day: older
 * counts are the owner's to correct.
 */
export async function removeEggLogForKiosk(
  actor: Actor,
  id: Ulid,
  at: Date,
  db: Database = database(),
): Promise<KioskActionOutcome> {
  if (!can(actor, "eggs.log", at)) return refused("This screen cannot log eggs.");
  if (!(await assertLiveDevice(actor, db))) return refused("This screen has been unpaired.");
  const deviceId = actor.deviceId ?? `kiosk-surface:${actor.id}`;

  const log = await repositoryFor<EggLog>(db, "eggLogs").findById(id);
  if (log === undefined || log.propertyId !== actor.propertyId) {
    return refused("That collection is not on the list.");
  }
  if (log.deletedAt !== undefined) return { ok: true };
  if (at.getTime() - new Date(log.collectedOn).getTime() > EGG_REMOVE_MS) {
    return refused("Only today's collections can be removed here.");
  }
  return push(
    db,
    actor.propertyId,
    deviceId,
    "eggLogs",
    log.id,
    "delete",
    log as unknown as Record<string, FieldValue>,
    softDelete(log, at, actor.id, "Removed at the egg board") as unknown as Record<
      string,
      FieldValue
    >,
  );
}

export interface MoveAnimalInput {
  readonly animalId: Ulid;
  readonly zoneId: Ulid;
  /**
   * The move was made a while before it arrived (kept with no signal), and
   * `at` is when it was made. A move somebody made since then stands.
   */
  readonly late?: boolean | undefined;
}

/**
 * Moving an animal from the Pen Board (spec §4.4, §5.1).
 *
 * `moveToZone` is the one place both the herd screen and the Pen Board decide
 * what closes and what opens — reused here rather than restated, so a kiosk
 * move and an admin move can never disagree about the rule. Everything it
 * needs comes straight from Postgres: a kiosk write action is a single
 * request with no local store of its own reads to lean on the way the
 * client-side herd screen does.
 *
 * A cow's unweaned calves move with her (§6), in the same push: the Pen Board
 * is where a pair is most often walked to a new trap, and a kiosk move that
 * left the calf behind on the record would be the one screen telling the truth
 * about the cow and a lie about the calf.
 */
export async function moveAnimalForKiosk(
  actor: Actor,
  input: MoveAnimalInput,
  at: Date,
  db: Database = database(),
): Promise<KioskActionOutcome> {
  if (!can(actor, "animals.move", at)) return refused("This screen cannot move animals.");
  if (!(await assertLiveDevice(actor, db))) return refused("This screen has been unpaired.");
  const deviceId = actor.deviceId ?? `kiosk-surface:${actor.id}`;

  const zone = await repositoryFor<Zone>(db, "zones").findById(input.zoneId);
  if (zone === undefined || zone.propertyId !== actor.propertyId) {
    return refused("That pen is not on this property.");
  }

  const zones = await repositoryFor<Zone>(db, "zones").list({ propertyId: actor.propertyId });
  const indoorZoneIds = new Set(zones.filter((z) => z.indoor).map((z) => z.id));

  const assignments = await repositoryFor<ZoneAssignment>(db, "zoneAssignments").list({
    propertyId: actor.propertyId,
  });
  if (openAssignments(assignments, input.animalId).length === 0) {
    return refused("That animal has no current location to move from.");
  }
  if (
    input.late === true &&
    assignments.some(
      (assignment) =>
        assignment.animalId === input.animalId &&
        assignment.deletedAt === undefined &&
        assignment.periodFrom.getTime() > at.getTime(),
    )
  ) {
    return refused("It has been moved again since.");
  }

  const [animals, profiles, calvings] = await Promise.all([
    repositoryFor<Animal>(db, "animals").list({ propertyId: actor.propertyId }),
    repositoryFor<CattleProfile>(db, "cattleProfiles").list({ propertyId: actor.propertyId }),
    repositoryFor<CalvingRecord>(db, "calvingRecords").list({ propertyId: actor.propertyId }),
  ]);
  // The same places every move refuses (Eli, 2026-12-16).
  const moving = animals.find((animal) => animal.id === input.animalId);
  const refusal = moving === undefined ? undefined : moveRefusal(moving, zone);
  if (refusal !== undefined) return refused(refusal);

  const party = withCalvesAtFoot([input.animalId], {
    animals,
    profiles,
    calvings,
    assignments,
    indoorZoneIds,
    asOf: at,
  });

  const meta = { at, deviceId };
  const ids = { next: () => encodeUlid(at.getTime()) };
  const entries = party.flatMap((member) => {
    const { closed, opened } = moveToZone(
      assignments,
      {
        id: encodeUlid(at.getTime()) as Ulid,
        propertyId: actor.propertyId,
        createdAt: at,
        updatedAt: at,
        animalId: member.animalId,
        zoneId: input.zoneId,
        indoor: zone.indoor,
        at,
        // A pet is in one place at a time.
        onePlace: animals.some((animal) => animal.id === member.animalId && livesInHouse(animal)),
      },
      indoorZoneIds,
    );

    return [
      ...closed.map((assignment) => ({
        id: ids.next(),
        operation: "update" as const,
        patch: {
          entity: "zoneAssignments",
          recordId: assignment.id,
          changes: diff({}, { periodTo: assignment.periodTo } as Record<string, FieldValue>, meta),
        },
        queuedAt: at,
        deviceId,
        attempts: 0,
      })),
      // Absent when she is already standing in the target zone — the whole
      // move is a no-op past whatever `closed` repaired, and writing a second
      // identical assignment is exactly the fault `moveToZone` now refuses to
      // produce.
      ...(opened === undefined
        ? []
        : [
            {
              id: ids.next(),
              operation: "create" as const,
              patch: {
                entity: "zoneAssignments",
                recordId: opened.id,
                changes: diff(
                  {},
                  {
                    animalId: opened.animalId,
                    zoneId: opened.zoneId,
                    slot: opened.slot,
                    periodFrom: opened.periodFrom,
                  } as Record<string, FieldValue>,
                  meta,
                ),
              },
              queuedAt: at,
              deviceId,
              attempts: 0,
            },
          ]),
    ];
  });

  if (entries.length === 0) return { ok: true };

  const result = await applyPushAndMark(db, entries, {
    propertyId: actor.propertyId,
    clock: systemClock(),
    ids,
  });

  return result.rejected.length === 0
    ? { ok: true }
    : refused(result.rejected[0]?.reason ?? "The farm refused that move.");
}

export interface BarnStepInput {
  readonly enrollmentId: Ulid;
  readonly step: string;
  /** Noon on the day in the screen's own timezone. */
  readonly day: Date;
  readonly done: boolean;
}

/**
 * A tick on the barn day board (Eli, 2026-12-01): one step of one calf's day.
 *
 * Stored as a `TrainingLog` carrying the step's key, so the admin's calf page
 * and the owner's count of days worked read the same rows. The step has to be
 * one this calf has on that day, worked out again here from the enrollment
 * rather than trusted from the screen. Ticking twice is a no-op, and untick
 * is a tombstone, never a DELETE.
 */
export async function setBarnStepForKiosk(
  actor: Actor,
  input: BarnStepInput,
  at: Date,
  db: Database = database(),
): Promise<KioskActionOutcome> {
  if (!can(actor, "chores.complete", at)) return refused("This screen cannot tick the barn day.");
  if (!(await assertLiveDevice(actor, db))) return refused("This screen has been unpaired.");
  const deviceId = actor.deviceId ?? `kiosk-surface:${actor.id}`;

  const enrollment = await repositoryFor<ProgramEnrollment>(db, "programEnrollments").findById(
    input.enrollmentId,
  );
  if (
    enrollment === undefined ||
    enrollment.propertyId !== actor.propertyId ||
    enrollment.deletedAt !== undefined ||
    enrollment.endedOn !== undefined
  ) {
    return refused("That calf is not on the program any more.");
  }
  const step = barnStepsFor(enrollment, input.day).find(
    (candidate) => candidate.key === input.step,
  );
  if (step === undefined) return refused("That is not on her day today.");

  const key = barnDayKey(input.day);
  const logs = await repositoryFor<TrainingLog>(db, "trainingLogs").list({
    propertyId: actor.propertyId,
  });
  const existing = logs.find(
    (log) =>
      log.enrollmentId === enrollment.id &&
      log.routineStep === step.key &&
      log.deletedAt === undefined &&
      barnDayKey(log.loggedOn) === key,
  );

  if (input.done) {
    if (existing !== undefined) return { ok: true };
    const id = encodeUlid(at.getTime()) as Ulid;
    const fields: TrainingLog = {
      id,
      propertyId: actor.propertyId,
      createdAt: at,
      updatedAt: at,
      enrollmentId: enrollment.id,
      loggedOn: input.day,
      activity: step.label,
      milestonesAchieved: [],
      visibleToOwner: false,
      routineStep: step.key,
    };
    return push(
      db,
      actor.propertyId,
      deviceId,
      "trainingLogs",
      id,
      "create",
      {},
      fields as unknown as Record<string, FieldValue>,
    );
  }

  if (existing === undefined) return { ok: true };
  return push(
    db,
    actor.propertyId,
    deviceId,
    "trainingLogs",
    existing.id,
    "delete",
    existing as unknown as Record<string, FieldValue>,
    softDelete(existing, at, actor.id, "Unticked") as unknown as Record<string, FieldValue>,
  );
}

/** One change, through the same door `tickChore` and `applyPush` share. */
export interface LogMachineInput {
  readonly equipmentId: Ulid;
  /** Gallons that went in, for a fill-up. */
  readonly gallons?: number | undefined;
  /** What the hour meter or odometer read. */
  readonly meter?: number | undefined;
  /** Made on the screen, so the same tap sent twice is one record each. */
  readonly fuelId?: Ulid | undefined;
  readonly meterId?: Ulid | undefined;
  /** Kept with no signal and sent later: a newer reading may already be in. */
  readonly late?: boolean | undefined;
}

/** Bigger than any farm fill-up or meter, so a slip of the thumb is caught. */
export const MAX_KIOSK_GALLONS = 500;
export const MAX_KIOSK_METER = 2_000_000;

/**
 * A fill-up or a meter reading from the barn tablet (the owner, 2026-12-10:
 * "a meter reading by whoever fills up"; EQUIP-R4, R5).
 *
 * A fill-up carries the meter too when it was read, so miles per gallon and
 * the next service both have it. The meter is read on the machine's own kind,
 * hours or miles, the way its page reads it.
 */
export async function logMachineForKiosk(
  actor: Actor,
  input: LogMachineInput,
  at: Date,
  db: Database = database(),
): Promise<KioskActionOutcome> {
  if (!can(actor, "equipment.log", at)) return refused("This screen cannot log machines.");
  if (!(await assertLiveDevice(actor, db))) return refused("This screen has been unpaired.");
  const deviceId = actor.deviceId ?? `kiosk-surface:${actor.id}`;

  const { gallons, meter } = input;
  if (gallons === undefined && meter === undefined) {
    return refused("Enter the gallons, the meter, or both.");
  }
  if (
    gallons !== undefined &&
    !(Number.isFinite(gallons) && gallons > 0 && gallons <= MAX_KIOSK_GALLONS)
  ) {
    return refused(`Enter the gallons as a number from 0.1 to ${MAX_KIOSK_GALLONS}.`);
  }
  if (meter !== undefined && !(Number.isFinite(meter) && meter >= 0 && meter <= MAX_KIOSK_METER)) {
    return refused("Enter the meter as it reads, like 412.7.");
  }

  const machine = await repositoryFor<Equipment>(db, "equipment").findById(input.equipmentId);
  if (
    machine === undefined ||
    machine.propertyId !== actor.propertyId ||
    machine.deletedAt !== undefined
  ) {
    return refused("That machine is not on this farm.");
  }

  const readings = (
    await repositoryFor<MeterReading>(db, "meterReadings").list({ propertyId: actor.propertyId })
  ).filter((reading) => reading.equipmentId === machine.id && reading.deletedAt === undefined);
  const kind = meterKindFor(machine, readings);
  const last = latestReading(readings, machine.id, kind);
  if (meter !== undefined && input.late !== true && last !== undefined && meter < last.value) {
    return refused(
      `That is below the last reading, ${last.value.toLocaleString("en-US")} ${kind}. Check the number.`,
    );
  }

  if (gallons !== undefined) {
    const id = input.fuelId ?? (encodeUlid(at.getTime()) as Ulid);
    const held = await repositoryFor<FuelLog>(db, "fuelLogs").findById(id);
    if (held === undefined) {
      const fill: FuelLog = {
        id,
        propertyId: actor.propertyId,
        createdAt: at,
        updatedAt: at,
        equipmentId: machine.id,
        gallons: Math.round(gallons * 10) / 10,
        filledOn: at,
        ...(meter === undefined ? {} : { [kind]: meter }),
      };
      if (!fuelLogSchema.safeParse(fill).success)
        return refused("That fill-up could not be saved.");
      const saved = await push(
        db,
        actor.propertyId,
        deviceId,
        "fuelLogs",
        id,
        "create",
        {},
        fill as unknown as Record<string, FieldValue>,
      );
      if (!saved.ok) return saved;
    } else if (held.propertyId !== actor.propertyId) {
      return refused("That fill-up could not be read.");
    }
  }

  if (meter !== undefined) {
    const id = input.meterId ?? (encodeUlid(at.getTime() + 1) as Ulid);
    const held = await repositoryFor<MeterReading>(db, "meterReadings").findById(id);
    if (held === undefined) {
      const reading: MeterReading = {
        id,
        propertyId: actor.propertyId,
        createdAt: at,
        updatedAt: at,
        equipmentId: machine.id,
        kind,
        value: meter,
        readOn: at,
      };
      if (!meterReadingSchema.safeParse(reading).success) {
        return refused("That meter reading could not be saved.");
      }
      const saved = await push(
        db,
        actor.propertyId,
        deviceId,
        "meterReadings",
        id,
        "create",
        {},
        reading as unknown as Record<string, FieldValue>,
      );
      if (!saved.ok) return saved;
    } else if (held.propertyId !== actor.propertyId) {
      return refused("That meter reading could not be read.");
    }
  }

  return { ok: true };
}

async function push(
  db: Database,
  propertyId: Ulid,
  deviceId: string,
  entity: string,
  recordId: Ulid,
  operation: "create" | "update" | "delete",
  before: Record<string, FieldValue>,
  after: Record<string, FieldValue>,
): Promise<KioskActionOutcome> {
  const at = new Date();
  const ids = { next: () => encodeUlid(at.getTime()) };

  const result = await applyPushAndMark(
    db,
    [
      {
        id: ids.next(),
        operation,
        patch: { entity, recordId, changes: diff(before, after, { at, deviceId }) },
        queuedAt: at,
        deviceId,
        attempts: 0,
      },
    ],
    { propertyId, clock: systemClock(), ids },
  );

  return result.rejected.length === 0
    ? { ok: true }
    : refused(result.rejected[0]?.reason ?? "The farm refused that change.");
}
