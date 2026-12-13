import { z } from "zod";

import {
  addCalendarDays,
  baseRecordSchema,
  startOfDay,
  ulidSchema,
  withdrawalClearDay,
  type BaseRecord,
  type Ulid,
} from "@galaxy-farm/core";

import type { Variety } from "./beds.js";

/**
 * Plantings, care, harvest and the rotation guard (spec §5.5).
 *
 * The expected harvest date derives from the variety's days-to-maturity rather
 * than being typed, per §2 — correcting a planting date has to move the
 * harvest window with it.
 */

export const PLANTING_METHODS = ["direct_sow", "transplant", "indoor_start"] as const;
export type PlantingMethod = (typeof PLANTING_METHODS)[number];

/**
 * Where a planting is in its life.
 *
 * `started` is seed sown indoors; `hardening` is a seedling going out for a
 * few hours a day to toughen up before it is planted, which is the step that
 * gets forgotten and kills a tray of peppers in one windy afternoon. Both are
 * before the ground, so neither needs a bed yet.
 */
export const PLANTING_STATUSES = [
  "planned",
  "started",
  "hardening",
  "growing",
  "harvesting",
  "finished",
  "failed",
] as const;
export type PlantingStatus = (typeof PLANTING_STATUSES)[number];

/** Statuses before anything is in the ground — no bed needed yet. */
export const NOT_IN_GROUND: ReadonlySet<PlantingStatus> = new Set([
  "planned",
  "started",
  "hardening",
]);

export interface Planting extends BaseRecord {
  /**
   * The bed it grows in. Optional until it goes in the ground: a tray of
   * tomato seedlings on the windowsill has no bed, and asking for one made
   * people pick any bed and then move it, which wrote a false rotation history.
   */
  readonly bedId?: Ulid | undefined;
  readonly varietyId: Ulid;
  readonly method: PlantingMethod;
  readonly indoorStartedOn?: Date | undefined;
  /** When it started going out to harden off. */
  readonly hardenedOffOn?: Date | undefined;
  readonly plantedOn?: Date | undefined;
  readonly status: PlantingStatus;
  readonly quantity?: number | undefined;
  readonly notes?: string | undefined;
}

export const plantingSchema = baseRecordSchema
  .extend({
    bedId: ulidSchema.optional(),
    varietyId: ulidSchema,
    method: z.enum(PLANTING_METHODS),
    indoorStartedOn: z.coerce.date().optional(),
    hardenedOffOn: z.coerce.date().optional(),
    plantedOn: z.coerce.date().optional(),
    status: z.enum(PLANTING_STATUSES),
    quantity: z.number().positive().optional(),
    notes: z.string().max(2000).optional(),
  })
  .refine(
    (planting) =>
      planting.indoorStartedOn === undefined ||
      planting.plantedOn === undefined ||
      planting.plantedOn >= planting.indoorStartedOn,
    { message: "Transplanted before it was started", path: ["plantedOn"] },
  )
  .refine((planting) => NOT_IN_GROUND.has(planting.status) || planting.bedId !== undefined, {
    message: "Choose the bed it is growing in",
    path: ["bedId"],
  }) as unknown as z.ZodType<Planting>;

export const GARDEN_CARE_ACTIONS = [
  "fertilize",
  "water",
  "weed",
  "pest_treatment",
  "amend",
  "manure",
] as const;
export type GardenCareAction = (typeof GARDEN_CARE_ACTIONS)[number];

export interface GardenCareLog extends BaseRecord {
  readonly bedId?: Ulid | undefined;
  readonly plantingId?: Ulid | undefined;
  readonly action: GardenCareAction;
  readonly performedOn: Date;
  readonly product?: string | undefined;
  /** How much went on, in the label's own words: "2 oz per gallon". */
  readonly rate?: string | undefined;
  /**
   * The pre-harvest interval: days from this to a safe picking (GARDEN-R7).
   * Typed off the product label, or the grower's own rule for manure. The app
   * keeps no table of intervals, so a blank one holds nothing.
   */
  readonly preHarvestDays?: number | undefined;
  readonly notes?: string | undefined;
}

export const gardenCareLogSchema = baseRecordSchema
  .extend({
    bedId: ulidSchema.optional(),
    plantingId: ulidSchema.optional(),
    action: z.enum(GARDEN_CARE_ACTIONS),
    performedOn: z.coerce.date(),
    product: z.string().max(160).optional(),
    rate: z.string().max(120).optional(),
    preHarvestDays: z.number().int().min(0).max(730).optional(),
    notes: z.string().max(2000).optional(),
  })
  .refine((log) => log.bedId !== undefined || log.plantingId !== undefined, {
    message: "Say which bed or planting this was",
    path: ["bedId"],
  }) as unknown as z.ZodType<GardenCareLog>;

export interface HarvestLog extends BaseRecord {
  readonly plantingId: Ulid;
  readonly harvestedOn: Date;
  /** Optional: a picking nobody weighed is still a picking, and the date is the point. */
  readonly quantity?: number | undefined;
  readonly unit: HarvestUnit;
  readonly notes?: string | undefined;
}

/**
 * What a picking is measured in (GARDEN-R1). The bushel basket, the gallon
 * bucket and the dozen ears are how a garden is actually picked; never added
 * across, so a new unit costs nothing in the totals.
 */
export const HARVEST_UNITS = [
  "lb",
  "oz",
  "each",
  "bunch",
  "dozen",
  "pint",
  "quart",
  "gallon",
  "bushel",
] as const;
export type HarvestUnit = (typeof HARVEST_UNITS)[number];

export const harvestLogSchema = baseRecordSchema.extend({
  plantingId: ulidSchema,
  harvestedOn: z.coerce.date(),
  quantity: z.number().positive().optional(),
  unit: z.enum(HARVEST_UNITS),
  notes: z.string().max(1000).optional(),
}) as unknown as z.ZodType<HarvestLog>;

/**
 * How a harvest is put by. Pickled is not canned (a fridge pickle never sees a
 * canner), a root cellar is not freezing, and freeze-drying keeps for years
 * where drying keeps for months — each answers "how long will this last"
 * differently.
 */
export const PRESERVATION_METHODS = [
  "canned",
  "pickled",
  "frozen",
  "dried",
  "freeze_dried",
  "fermented",
  "cellared",
] as const;
export type PreservationMethod = (typeof PRESERVATION_METHODS)[number];

export interface PreservationLog extends BaseRecord {
  readonly harvestLogId?: Ulid | undefined;
  readonly label: string;
  readonly method: PreservationMethod;
  /**
   * Optional, and may reach zero: the count is edited down as jars are eaten,
   * and a batch eaten to nothing is still a batch that was made.
   */
  readonly quantity?: number | undefined;
  readonly unit: "jar" | "quart" | "pint" | "bag" | "lb";
  readonly preservedOn: Date;
  readonly storageLocation?: string | undefined;
  /** The code on the lid that ties a jar back to this batch (GARDEN-R8). */
  readonly lot?: string | undefined;
  /**
   * A canned low-acid food: vegetables, beans, meat, soup. It needs a pressure
   * canner, and its entry links out to the extension process times. No time or
   * pressure is stored here (GARDEN-R19).
   */
  readonly lowAcid?: boolean | undefined;
  readonly notes?: string | undefined;
}

export const preservationLogSchema = baseRecordSchema.extend({
  harvestLogId: ulidSchema.optional(),
  label: z.string().min(1, "Label the jar").max(120),
  method: z.enum(PRESERVATION_METHODS),
  quantity: z.number().min(0).optional(),
  unit: z.enum(["jar", "quart", "pint", "bag", "lb"]),
  preservedOn: z.coerce.date(),
  storageLocation: z.string().max(160).optional(),
  lot: z.string().max(60).optional(),
  lowAcid: z.boolean().optional(),
  notes: z.string().max(2000).optional(),
}) as unknown as z.ZodType<PreservationLog>;

/**
 * Where a low-acid entry sends the canner (GARDEN-R8, R19). Links, not rules:
 * the process time depends on the food, the jar and the altitude, and the
 * extension tables are the ones kept current.
 */
export const LOW_ACID_SOURCES = [
  {
    label: "Process times by food and jar size",
    from: "University of Minnesota Extension",
    href: "https://extension.umn.edu/preserving-and-preparing/canning-quick-reference-guides",
  },
  {
    label: "Pressure and time at your altitude",
    from: "National Center for Home Food Preservation",
    href: "https://nchfp.uga.edu/how/can/general-information/ensuring-safe-canned-foods/",
  },
] as const;

/** The first day a crop may be picked again after one spray or spreading. */
export function harvestAllowedFrom(
  entry: Pick<GardenCareLog, "performedOn" | "preHarvestDays">,
): Date | undefined {
  // The same day arithmetic as every other withdrawal (X-R11).
  return entry.preHarvestDays === undefined
    ? undefined
    : withdrawalClearDay(entry.performedOn, entry.preHarvestDays);
}

export interface HarvestHold {
  /** The first day picking is allowed. */
  readonly allowedFrom: Date;
  /** The spray or spreading that sets it. */
  readonly entry: GardenCareLog;
}

/**
 * What holds a planting's harvest (GARDEN-R7).
 *
 * An entry against the planting holds that planting. An entry against the bed
 * itself holds everything standing in it, whenever it was planted: manure
 * spread in March still counts for the lettuce sown in April. Of several, the
 * one that runs longest wins.
 *
 * Asked of a day, only what holds on that day counts: a spray holds nothing
 * picked before it went on, and one that has run out holds nothing. Without a
 * day it is whatever ever held, for the caller to ask `heldOn` about.
 */
export function harvestHold(
  planting: Pick<Planting, "id" | "bedId">,
  care: readonly GardenCareLog[],
  on?: Date,
): HarvestHold | undefined {
  let held: HarvestHold | undefined;
  for (const entry of care) {
    const applies =
      entry.plantingId === planting.id ||
      (entry.plantingId === undefined &&
        entry.bedId !== undefined &&
        entry.bedId === planting.bedId);
    if (!applies) continue;
    const allowedFrom = harvestAllowedFrom(entry);
    if (allowedFrom === undefined) continue;
    const hold = { allowedFrom, entry };
    if (on !== undefined && !heldOn(hold, on)) continue;
    if (held === undefined || allowedFrom > held.allowedFrom) held = hold;
  }
  return held;
}

/**
 * Whether a picking on this day falls inside the hold: on or after the day it
 * went on, and before the day it clears. Warns, never blocks.
 */
export function heldOn(hold: HarvestHold, day: Date): boolean {
  const picked = startOfDay(day);
  return picked >= startOfDay(hold.entry.performedOn) && picked < hold.allowedFrom;
}

/**
 * When to expect a harvest.
 *
 * Counted from transplant or direct sow, not from an indoor start: days to
 * maturity on a packet is measured from the plant going in the ground for a
 * transplanted crop, and counting from the seed tray would put tomatoes six
 * weeks early.
 */
export function expectedHarvestDate(
  planting: Pick<Planting, "plantedOn" | "method" | "indoorStartedOn">,
  variety: Pick<Variety, "daysToMaturity">,
  crop?: { readonly daysToMaturity?: number | undefined },
): Date | undefined {
  // The variety's packet first, then the crop's typical figure — a variety
  // saved without days still has a tomato's seventy-five.
  const days = variety.daysToMaturity ?? crop?.daysToMaturity;
  if (days === undefined) return undefined;
  const from =
    planting.plantedOn ?? (planting.method === "direct_sow" ? planting.indoorStartedOn : undefined);
  if (from === undefined) return undefined;
  return addCalendarDays(from, days);
}

export const DEFAULT_ROTATION_YEARS = 3;

export interface RotationWarning {
  readonly bedId: Ulid;
  readonly family: string;
  readonly lastPlantedOn: Date;
  readonly yearsSince: number;
}

/**
 * Would planting this family here break the rotation?
 *
 * Checked on the botanical family, not the crop: tomatoes following peppers is
 * the mistake, and the two share nothing but a family. §5.5 asks for a visible
 * warning in the designer rather than a block — a gardener who knows they are
 * breaking rotation and is doing it anyway is not making a mistake.
 */
export function rotationWarning(
  bedId: Ulid,
  family: string,
  history: ReadonlyArray<{ bedId: Ulid; family: string; plantedOn: Date }>,
  now: Date,
  years: number = DEFAULT_ROTATION_YEARS,
): RotationWarning | undefined {
  const previous = history
    .filter((entry) => entry.bedId === bedId && entry.family === family)
    .sort((left, right) => right.plantedOn.getTime() - left.plantedOn.getTime())[0];

  if (previous === undefined) return undefined;

  const yearsSince = (now.getTime() - previous.plantedOn.getTime()) / (365.25 * 86_400_000);
  if (yearsSince >= years) return undefined;

  return { bedId, family, lastPlantedOn: previous.plantedOn, yearsSince };
}

/**
 * Everything harvested from one planting, which is the yield picture.
 *
 * A picking with no amount counts towards nothing: it says when, not how much.
 */
export function totalHarvest(
  logs: readonly HarvestLog[],
  plantingId: Ulid,
): Map<HarvestLog["unit"], number> {
  const totals = new Map<HarvestLog["unit"], number>();

  for (const log of logs) {
    if (log.plantingId !== plantingId || log.quantity === undefined) continue;
    totals.set(log.unit, (totals.get(log.unit) ?? 0) + log.quantity);
  }

  return totals;
}
