import { z } from "zod";

import {
  addDays,
  baseRecordSchema,
  moneySchema,
  ulidSchema,
  type BaseRecord,
  type Money,
  type Ulid,
} from "@galaxy-farm/core";

/**
 * The fleet, and when things are due (spec §5.6).
 *
 * Maintenance is triggered three ways — hours, miles, or months — and §5.6
 * allows "any combination". A rule with two triggers is due when the *first*
 * one comes up, which is the only reading that keeps oil in an engine that
 * sits all winter and then runs eighty hours in a fortnight.
 */

/**
 * "handling" is the squeeze chute, the tub, the alley gates and the head
 * catch (EQUIP-R26): gear with no engine that still wants a service and a
 * safety check, kept where it stands (`zoneId`, the tub and chute).
 */
export const EQUIPMENT_CATEGORIES = [
  "vehicle",
  "trailer",
  "implement",
  "tool",
  "handling",
] as const;
export type EquipmentCategory = (typeof EQUIPMENT_CATEGORIES)[number];

export const EQUIPMENT_STATUSES = ["in_service", "down", "sold", "retired"] as const;
export type EquipmentStatus = (typeof EQUIPMENT_STATUSES)[number];

export interface Equipment extends BaseRecord {
  readonly name: string;
  readonly category: EquipmentCategory;
  readonly make?: string | undefined;
  readonly model?: string | undefined;
  readonly year?: number | undefined;
  readonly vin?: string | undefined;
  readonly status: EquipmentStatus;
  readonly purchasedOn?: Date | undefined;
  readonly purchasePrice?: Money | undefined;
  /**
   * When the registration and the insurance run out (EQUIP-R13).
   *
   * Two dates and nothing else: the reminder is the point, and the papers
   * themselves stay in the glovebox. A title has no expiry, so it has no date.
   */
  readonly registrationExpiresOn?: Date | undefined;
  readonly insuranceExpiresOn?: Date | undefined;
  readonly photoKeys: readonly string[];
  readonly notes?: string | undefined;
  /** What is wrong, said while it is down (EQUIP-R16). Cleared when it is fixed. */
  readonly downReason?: string | undefined;
  /** Who sold it and who fixes it, from Contacts (EQUIP-R17). */
  readonly dealerId?: Ulid | undefined;
  readonly mechanicId?: Ulid | undefined;
  /** Where it stands: the chute in the tub and chute (EQUIP-R26). */
  readonly zoneId?: Ulid | undefined;
  /** The pre-use check, one item a line, ticked from the phone (EQUIP-R15). */
  readonly checklist?: readonly string[] | undefined;
}

export const equipmentSchema = baseRecordSchema.extend({
  name: z.string().min(1, "Name the machine").max(120),
  category: z.enum(EQUIPMENT_CATEGORIES),
  make: z.string().max(80).optional(),
  model: z.string().max(80).optional(),
  year: z.number().int().min(1900).max(2100).optional(),
  vin: z.string().max(40).optional(),
  status: z.enum(EQUIPMENT_STATUSES),
  purchasedOn: z.coerce.date().optional(),
  purchasePrice: moneySchema.optional(),
  registrationExpiresOn: z.coerce.date().optional(),
  insuranceExpiresOn: z.coerce.date().optional(),
  photoKeys: z.array(z.string()),
  notes: z.string().max(5000).optional(),
  // A list of the open repairs' symptoms when they are the reason, so room for several.
  downReason: z.string().max(4000).optional(),
  dealerId: ulidSchema.optional(),
  mechanicId: ulidSchema.optional(),
  zoneId: ulidSchema.optional(),
  checklist: z.array(z.string().min(1).max(160)).max(40).optional(),
}) as unknown as z.ZodType<Equipment>;

export const METER_KINDS = ["hours", "miles"] as const;
export type MeterKind = (typeof METER_KINDS)[number];

export interface MeterReading extends BaseRecord {
  readonly equipmentId: Ulid;
  readonly kind: MeterKind;
  readonly value: number;
  readonly readOn: Date;
  readonly notes?: string | undefined;
}

export const meterReadingSchema = baseRecordSchema.extend({
  equipmentId: ulidSchema,
  kind: z.enum(METER_KINDS),
  value: z.number().min(0),
  readOn: z.coerce.date(),
  notes: z.string().max(1000).optional(),
}) as unknown as z.ZodType<MeterReading>;

export interface MaintenanceRule extends BaseRecord {
  readonly equipmentId: Ulid;
  readonly task: string;
  readonly everyHours?: number | undefined;
  readonly everyMiles?: number | undefined;
  readonly everyMonths?: number | undefined;
  readonly parts?: string | undefined;
  readonly active: boolean;
}

export const maintenanceRuleSchema = baseRecordSchema
  .extend({
    equipmentId: ulidSchema,
    task: z.string().min(1, "Say what the job is").max(160),
    everyHours: z.number().positive().optional(),
    everyMiles: z.number().positive().optional(),
    everyMonths: z.number().positive().optional(),
    parts: z.string().max(1000).optional(),
    active: z.boolean(),
  })
  .refine(
    (rule) =>
      rule.everyHours !== undefined ||
      rule.everyMiles !== undefined ||
      rule.everyMonths !== undefined,
    // A rule with no trigger never comes due, which is the same as not existing
    // except that it looks like coverage on a screen.
    { message: "A maintenance rule needs at least one trigger", path: ["everyMonths"] },
  ) as unknown as z.ZodType<MaintenanceRule>;

/**
 * What a service-log entry is (EQUIP-R15, R16). Absent is "service", which is
 * every entry written before there was a choice.
 */
export const MAINTENANCE_KINDS = ["service", "repair", "check"] as const;
export type MaintenanceKind = (typeof MAINTENANCE_KINDS)[number];

export interface MaintenanceLog extends BaseRecord {
  readonly equipmentId: Ulid;
  readonly kind?: MaintenanceKind | undefined;
  /** A repair: what went wrong, as it was noticed. */
  readonly symptom?: string | undefined;
  /** A repair: the day it ran again. Absent while it is still broken. */
  readonly fixedOn?: Date | undefined;
  /** Who did the work, from Contacts: the mechanic or the dealer. */
  readonly contactId?: Ulid | undefined;
  /** A check: who ticked it, by name, as they said it. */
  readonly doneBy?: string | undefined;
  /** A repair opened by a failed pre-use check: that check. */
  readonly checkId?: Ulid | undefined;
  readonly ruleId?: Ulid | undefined;
  readonly task: string;
  readonly performedOn: Date;
  readonly cost?: Money | undefined;
  readonly parts?: string | undefined;
  /** Meter at the time, so the next interval measures from the right place. */
  readonly hours?: number | undefined;
  readonly miles?: number | undefined;
  readonly notes?: string | undefined;
}

export const maintenanceLogSchema = baseRecordSchema.extend({
  equipmentId: ulidSchema,
  kind: z.enum(MAINTENANCE_KINDS).optional(),
  symptom: z.string().max(300).optional(),
  fixedOn: z.coerce.date().optional(),
  contactId: ulidSchema.optional(),
  doneBy: z.string().max(80).optional(),
  checkId: ulidSchema.optional(),
  ruleId: ulidSchema.optional(),
  task: z.string().min(1).max(160),
  performedOn: z.coerce.date(),
  cost: moneySchema.optional(),
  parts: z.string().max(1000).optional(),
  hours: z.number().min(0).optional(),
  miles: z.number().min(0).optional(),
  notes: z.string().max(5000).optional(),
}) as unknown as z.ZodType<MaintenanceLog>;

export interface FuelLog extends BaseRecord {
  readonly equipmentId: Ulid;
  readonly gallons: number;
  /**
   * What the fill cost, if anybody kept the receipt.
   *
   * Optional because farm diesel comes out of a bulk tank as often as from a
   * pump: the gallons and the odometer are what miles per gallon needs, and a
   * fill with no price is left out of the cost rather than counted as free.
   */
  readonly cost?: Money | undefined;
  readonly filledOn: Date;
  readonly hours?: number | undefined;
  readonly miles?: number | undefined;
  readonly notes?: string | undefined;
}

export const fuelLogSchema = baseRecordSchema.extend({
  equipmentId: ulidSchema,
  gallons: z.number().positive("Say how many gallons went in"),
  cost: moneySchema.optional(),
  filledOn: z.coerce.date(),
  hours: z.number().min(0).optional(),
  miles: z.number().min(0).optional(),
  notes: z.string().max(1000).optional(),
}) as unknown as z.ZodType<FuelLog>;

/**
 * The latest reading of one meter, with the day it was taken.
 *
 * The date matters as much as the number to anything that has to put a
 * meter-triggered rule on a calendar: "due at 250 hours" has no date of its
 * own, and the reading that carried it past 250 is the only honest one to use.
 */
export function latestReading(
  readings: readonly MeterReading[],
  equipmentId: Ulid,
  kind: MeterKind,
): MeterReading | undefined {
  return readings
    .filter((reading) => reading.equipmentId === equipmentId && reading.kind === kind)
    .sort((left, right) => (isLater(right, left) ? 1 : isLater(left, right) ? -1 : 0))[0];
}

/** Two readings this close are told apart by the meter, not the clock. */
const SAME_DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Whether `reading` came after `other` on the same meter.
 *
 * By when it was read, except within a day of each other: a meter only
 * climbs, so the higher one is the later. A reading typed with only its date
 * is stamped at noon, and one tapped on the barn tablet at seven that evening
 * otherwise sorted after it, though it showed fewer hours (seen 2026-12-14).
 */
function isLater(reading: MeterReading, other: MeterReading): boolean {
  const apart = reading.readOn.getTime() - other.readOn.getTime();
  if (Math.abs(apart) < SAME_DAY_MS && reading.value !== other.value) {
    return reading.value > other.value;
  }
  return apart > 0;
}

/**
 * The latest reading of every meter on the place, in one pass.
 *
 * `latestReading` filters and sorts the whole history for the one meter it is
 * asked about. A screen asking it once per machine — or `maintenanceDue`
 * asking it twice per rule — walks the same few hundred readings dozens of
 * times on every render, so those ask this once and look up.
 *
 * Ties keep the earlier entry, matching `latestReading`'s stable sort.
 */
export function latestReadings(readings: readonly MeterReading[]): Map<string, MeterReading> {
  const latest = new Map<string, MeterReading>();
  for (const reading of readings) {
    const key = meterKey(reading.equipmentId, reading.kind);
    const held = latest.get(key);
    if (held === undefined || isLater(reading, held)) {
      latest.set(key, reading);
    }
  }
  return latest;
}

/**
 * The meter a machine is read by: the one it has been read on, else miles for
 * something with wheels on the road and hours for the rest (EQUIP-R4).
 */
export function meterKindFor(
  machine: Pick<Equipment, "id" | "category">,
  readings: readonly MeterReading[],
): MeterKind {
  const own = readings
    .filter((reading) => reading.equipmentId === machine.id)
    .sort((left, right) => right.readOn.getTime() - left.readOn.getTime())[0];
  if (own !== undefined) return own.kind;
  return machine.category === "vehicle" ? "miles" : "hours";
}

/** The key `latestReadings` files a meter under. */
export function meterKey(equipmentId: Ulid, kind: MeterKind): string {
  return `${equipmentId}:${kind}`;
}

/** The latest reading of one meter. */
export function currentMeter(
  readings: readonly MeterReading[],
  equipmentId: Ulid,
  kind: MeterKind,
): number | undefined {
  return latestReading(readings, equipmentId, kind)?.value;
}

/** The most recent service logged against a rule. */
export function lastService(
  logs: readonly MaintenanceLog[],
  ruleId: Ulid,
): MaintenanceLog | undefined {
  return logs
    .filter((log) => log.ruleId === ruleId)
    .sort((left, right) => right.performedOn.getTime() - left.performedOn.getTime())[0];
}

/**
 * The meter as it stood at a service (EQUIP-R6).
 *
 * The form lets the hours be left blank, and a blank used to count as zero: on
 * a 400-hour tractor the next 100-hour service was "due at 100", so the job
 * showed overdue the moment it was logged. A blank now reads the meter off the
 * reading nearest the day, the last one on or before it or else the first one
 * after. A rule that has never been serviced still measures from zero, since
 * nothing on record says otherwise.
 */
export function meterAtService(
  log: Pick<MaintenanceLog, "equipmentId" | "performedOn" | "hours" | "miles"> | undefined,
  kind: MeterKind,
  readings: readonly MeterReading[],
): number {
  if (log === undefined) return 0;

  const typed = log[kind];
  if (typed !== undefined) return typed;

  const servicedAt = log.performedOn.getTime();
  let before: MeterReading | undefined;
  let after: MeterReading | undefined;
  for (const reading of readings) {
    if (reading.equipmentId !== log.equipmentId || reading.kind !== kind) continue;
    const readAt = reading.readOn.getTime();
    if (readAt <= servicedAt) {
      if (before === undefined || readAt > before.readOn.getTime()) before = reading;
    } else if (after === undefined || readAt < after.readOn.getTime()) {
      after = reading;
    }
  }
  return (before ?? after)?.value ?? 0;
}

/**
 * The date a months-triggered rule next comes due.
 *
 * Its own function because the calendar wants the date without the rest of the
 * verdict: `maintenanceDue` reports whichever trigger comes up first, and for
 * a rule with both hours and months that can be the one with no date on it at
 * all — leaving the month it is due in unreachable from the outside.
 */
export function maintenanceDueOn(
  rule: Pick<MaintenanceRule, "everyMonths" | "createdAt">,
  lastPerformedOn: Date | undefined,
): Date | undefined {
  if (rule.everyMonths === undefined) return undefined;
  // From the last service, or from when it was first recorded as due.
  return addDays(lastPerformedOn ?? rule.createdAt, Math.round(rule.everyMonths * 30.4375));
}

export interface MaintenanceDue {
  readonly rule: MaintenanceRule;
  /** Whichever trigger comes up first. */
  readonly reason: "hours" | "miles" | "months";
  readonly dueAt?: Date | undefined;
  readonly dueAtHours?: number | undefined;
  readonly dueAtMiles?: number | undefined;
  readonly overdue: boolean;
}

/**
 * What is due, and why.
 *
 * A rule with two triggers is due at whichever comes first, and the returned
 * `reason` says which — "overdue" with no explanation is a notification people
 * dismiss.
 */
export function maintenanceDue(
  rules: readonly MaintenanceRule[],
  logs: readonly MaintenanceLog[],
  readings: readonly MeterReading[],
  now: Date,
): MaintenanceDue[] {
  const due: MaintenanceDue[] = [];

  // Indexed once rather than searched per rule: the latest service per rule,
  // and the latest reading per meter. Same answers as `lastService` and
  // `currentMeter` — ties keep the earlier entry, as their stable sorts do.
  const meters = latestReadings(readings);
  const lastByRule = new Map<Ulid, MaintenanceLog>();
  for (const log of logs) {
    if (log.ruleId === undefined) continue;
    const held = lastByRule.get(log.ruleId);
    if (held === undefined || log.performedOn.getTime() > held.performedOn.getTime()) {
      lastByRule.set(log.ruleId, log);
    }
  }

  for (const rule of rules) {
    if (!rule.active) continue;

    const last = lastByRule.get(rule.id);

    const hours = meters.get(meterKey(rule.equipmentId, "hours"))?.value;
    const miles = meters.get(meterKey(rule.equipmentId, "miles"))?.value;

    const candidates: MaintenanceDue[] = [];

    if (rule.everyHours !== undefined && hours !== undefined) {
      const target = meterAtService(last, "hours", readings) + rule.everyHours;
      candidates.push({ rule, reason: "hours", dueAtHours: target, overdue: hours >= target });
    }
    if (rule.everyMiles !== undefined && miles !== undefined) {
      const target = meterAtService(last, "miles", readings) + rule.everyMiles;
      candidates.push({ rule, reason: "miles", dueAtMiles: target, overdue: miles >= target });
    }
    const target = maintenanceDueOn(rule, last?.performedOn);
    if (target !== undefined) {
      candidates.push({ rule, reason: "months", dueAt: target, overdue: now >= target });
    }

    // Overdue on any trigger wins; otherwise report the first configured one so
    // a screen can say what it is waiting on.
    const first = candidates.find((candidate) => candidate.overdue) ?? candidates[0];
    if (first !== undefined) due.push(first);
  }

  return due;
}

/** Fuel and maintenance together — §6's "equipment cost of ownership". */
export function costOfOwnership(
  equipmentId: Ulid,
  maintenance: readonly MaintenanceLog[],
  fuel: readonly FuelLog[],
): Money {
  const cents =
    maintenance
      .filter((log) => log.equipmentId === equipmentId)
      .reduce((total, log) => total + (log.cost?.cents ?? 0), 0) +
    fuel
      .filter((log) => log.equipmentId === equipmentId)
      .reduce((total, log) => total + (log.cost?.cents ?? 0), 0);

  return { cents };
}

/**
 * Miles per gallon between two fills.
 *
 * Undefined without two readings — a single fill says how much fuel went in
 * and nothing about how far it went.
 */
export function fuelEfficiency(fuel: readonly FuelLog[], equipmentId: Ulid): number | undefined {
  const withMiles = fuel
    .filter((log) => log.equipmentId === equipmentId && log.miles !== undefined)
    .sort((left, right) => (left.miles as number) - (right.miles as number));

  const first = withMiles[0];
  const last = withMiles[withMiles.length - 1];
  if (first === undefined || last === undefined || first === last) return undefined;

  // The first fill's gallons filled a tank burned before the first reading, so
  // it is excluded — this is the standard tank-to-tank method.
  const gallons = withMiles.slice(1).reduce((total, log) => total + log.gallons, 0);
  if (gallons <= 0) return undefined;

  return ((last.miles as number) - (first.miles as number)) / gallons;
}

/* ------------------------------------------------------- down until fixed */

/** One machine's repairs not yet fixed, oldest first (EQUIP-R16). */
export function openRepairsOf(
  logs: readonly MaintenanceLog[],
  equipmentId: Ulid,
): MaintenanceLog[] {
  return logs
    .filter(
      (log) =>
        log.equipmentId === equipmentId &&
        log.kind === "repair" &&
        log.fixedOn === undefined &&
        log.deletedAt === undefined,
    )
    .sort((left, right) => left.performedOn.getTime() - right.performedOn.getTime());
}

/** Why a machine is down because of its repairs: what is wrong, oldest first. */
export function repairDownReason(open: readonly MaintenanceLog[]): string {
  return open.map((log) => log.symptom ?? log.task).join(", ");
}

/**
 * What a machine's status becomes when its open repairs change (EQUIP-R16):
 * down while any is open, the reason naming them, and back in service when the
 * last is fixed or deleted.
 *
 * A machine is down "because of its repairs" when its reason is exactly the
 * list of them. One set down by hand for something else ("waiting on parts")
 * is left alone either way, so a repair never overrides somebody's word.
 * Undefined is "no change".
 */
export function statusAfterRepairs(
  machine: Pick<Equipment, "status" | "downReason">,
  before: readonly MaintenanceLog[],
  after: readonly MaintenanceLog[],
  takeDown: boolean,
): Partial<Pick<Equipment, "status" | "downReason">> | undefined {
  const byRepairs =
    machine.status === "down" &&
    before.length > 0 &&
    machine.downReason === repairDownReason(before);
  if (after.length === 0) {
    return byRepairs ? { status: "in_service", downReason: undefined } : undefined;
  }
  const reason = repairDownReason(after);
  if (machine.status === "in_service") {
    // Only a repair opened now takes it down: fixing, editing or a clean check
    // on a machine running with an open repair leaves it running.
    const opened = after.some((log) => !before.some((held) => held.id === log.id));
    return takeDown && opened ? { status: "down", downReason: reason } : undefined;
  }
  return byRepairs && reason !== machine.downReason ? { downReason: reason } : undefined;
}
