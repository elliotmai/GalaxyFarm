import type { Ulid } from "@galaxy-farm/core";
import {
  BED_TYPES,
  GARDEN_CARE_ACTIONS,
  HARVEST_UNITS,
  PLANTING_METHODS,
  PLANTING_STATUSES,
  PRESERVATION_METHODS,
  harvestAllowedFrom,
  type BedType,
  type GardenCareAction,
  type GardenCareLog,
  type PlantingMethod,
  type PlantingStatus,
  type PreservationLog,
  type PreservationMethod,
  type SeedInventory,
} from "@galaxy-farm/module-garden";

/**
 * How the garden's enums read out loud.
 *
 * One table rather than a ternary at each call site, because the three garden
 * screens all name the same things and a method spelled "Indoor start" on one
 * screen and "Start indoors" on another reads as two different operations.
 * `direct_sow` is a database value; nobody says it.
 */

export const BED_TYPE_LABEL: Readonly<Record<BedType, string>> = {
  raised_bed: "Raised bed",
  row: "Row",
  container: "Container",
  in_ground: "In ground",
};

export const BED_TYPE_OPTIONS = BED_TYPES.map((type) => ({
  value: type,
  label: BED_TYPE_LABEL[type],
}));

export const METHOD_LABEL: Readonly<Record<PlantingMethod, string>> = {
  direct_sow: "Direct sow",
  transplant: "Transplant",
  indoor_start: "Indoor start",
};

export const METHOD_OPTIONS = PLANTING_METHODS.map((method) => ({
  value: method,
  label: METHOD_LABEL[method],
}));

export const STATUS_LABEL: Readonly<Record<PlantingStatus, string>> = {
  planned: "Planned",
  started: "Started indoors",
  hardening: "Hardening off",
  growing: "Growing",
  harvesting: "Harvesting",
  finished: "Finished",
  failed: "Failed",
};

export const STATUS_OPTIONS = PLANTING_STATUSES.map((status) => ({
  value: status,
  label: STATUS_LABEL[status],
}));

export const CARE_ACTION_LABEL: Readonly<Record<GardenCareAction, string>> = {
  fertilize: "Fertilized",
  water: "Watered",
  weed: "Weeded",
  pest_treatment: "Pest treatment",
  amend: "Amended the soil",
  manure: "Spread manure",
};

/**
 * Care that puts nothing on the crop, so it carries no rate and no
 * pre-harvest interval (GARDEN-R7).
 */
export const NO_INTERVAL: ReadonlySet<GardenCareAction> = new Set(["water", "weed"]);

export const CARE_ACTION_OPTIONS = GARDEN_CARE_ACTIONS.map((action) => ({
  value: action,
  label: CARE_ACTION_LABEL[action],
}));

export const PRESERVATION_LABEL: Readonly<Record<PreservationMethod, string>> = {
  canned: "Canned",
  pickled: "Pickled",
  frozen: "Frozen",
  dried: "Dried",
  freeze_dried: "Freeze-dried",
  fermented: "Fermented",
  cellared: "Root cellar",
};

export const PRESERVATION_OPTIONS = PRESERVATION_METHODS.map((method) => ({
  value: method,
  label: PRESERVATION_LABEL[method],
}));

/** Seed comes in packets and in weights, and the two do not add up. */
export const SEED_UNITS: readonly SeedInventory["unit"][] = ["packet", "gram", "ounce", "seed"];

export const SEED_UNIT_OPTIONS = SEED_UNITS.map((unit) => ({ value: unit, label: unit }));

export const HARVEST_UNIT_OPTIONS = HARVEST_UNITS.map((unit) => ({ value: unit, label: unit }));

export const PANTRY_UNITS: readonly PreservationLog["unit"][] = [
  "jar",
  "quart",
  "pint",
  "bag",
  "lb",
];

export const PANTRY_UNIT_OPTIONS = PANTRY_UNITS.map((unit) => ({ value: unit, label: unit }));

const PLURALS: Readonly<Record<string, string>> = {
  packet: "packets",
  seed: "seeds",
  jar: "jars",
  quart: "quarts",
  pint: "pints",
  gallon: "gallons",
  bushel: "bushels",
  bag: "bags",
  bunch: "bunches",
  gram: "grams",
  ounce: "ounces",
};

/**
 * "6 jars", "1 packet" — the unit pluralized only when it is a countable one.
 *
 * Amounts are optional (a picking nobody weighed, a packet nobody counted), so
 * an absent one reads as `missing` rather than as "undefined lb".
 */
export function quantityLabel(
  quantity: number | undefined,
  unit: string,
  missing = "amount not noted",
): string {
  if (quantity === undefined) return missing;
  const rounded = Number.isInteger(quantity)
    ? String(quantity)
    : String(Number(quantity.toFixed(2)));
  // "dozen" stays as it is ("2 dozen"); lb, oz and each never take an s.
  const plural = PLURALS[unit];
  return `${rounded} ${plural !== undefined && quantity !== 1 ? plural : unit}`;
}

/** One plant's seed: every packet of it, read as one line (GARDEN-R22). */
export interface SeedLot {
  readonly varietyId: Ulid;
  readonly entries: readonly SeedInventory[];
}

/**
 * The seed box by plant, each plant once.
 *
 * Two packets of the same tomato bought a year apart are two entries and one
 * plant. Listed as entries, the plant shows twice and the box counts one more
 * than the plants screen does; every screen that counts seed counts these.
 */
export function seedByVariety(seed: readonly SeedInventory[]): SeedLot[] {
  const lots = new Map<Ulid, SeedInventory[]>();
  for (const entry of seed) {
    const list = lots.get(entry.varietyId) ?? [];
    list.push(entry);
    lots.set(entry.varietyId, list);
  }
  return [...lots].map(([varietyId, entries]) => ({ varietyId, entries }));
}

/** "3 packets, 20 grams": added within a unit and never across one. */
export function seedAmount(entries: readonly SeedInventory[]): string {
  const totals = new Map<string, number>();
  let uncounted = false;
  for (const entry of entries) {
    if (entry.quantity === undefined) uncounted = true;
    else totals.set(entry.unit, (totals.get(entry.unit) ?? 0) + entry.quantity);
  }
  const parts = [...totals].map(([unit, amount]) => quantityLabel(amount, unit));
  if (uncounted) parts.push(parts.length === 0 ? "amount not counted" : "some not counted");
  return parts.join(", ");
}

export function formatDate(value: Date): string {
  return value.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

/** What set a hold, in a few words: "Spinosad on Jun 7, 2026". */
export function holdSource(
  entry: Pick<GardenCareLog, "action" | "product" | "performedOn">,
): string {
  return `${entry.product ?? CARE_ACTION_LABEL[entry.action]} on ${formatDate(entry.performedOn)}`;
}

/** "7 days before harvest, pick from Jun 14, 2026", or nothing with no interval. */
export function intervalLine(
  entry: Pick<GardenCareLog, "performedOn" | "preHarvestDays">,
): string | undefined {
  const from = harvestAllowedFrom(entry);
  if (from === undefined || entry.preHarvestDays === undefined) return undefined;
  const days = entry.preHarvestDays;
  return `${days} day${days === 1 ? "" : "s"} before harvest, pick from ${formatDate(from)}`;
}

/** An optional number field: blank is "not given", not zero and not an error. */
export function optionalNumber(value: string): number | undefined {
  return value.trim() === "" ? undefined : Number(value.trim());
}

/** An optional text field: blank, or only spaces, is not a value. */
export function optionalText(value: string): string | undefined {
  return value.trim() === "" ? undefined : value.trim();
}

/** What a `<input type="date">` wants, in UTC so the day does not shift west. */
export function dateInputValue(value: Date | undefined): string {
  return value === undefined ? "" : value.toISOString().slice(0, 10);
}

/**
 * A date out of a date input, stored at midday.
 *
 * Midday UTC rather than midnight, for the reason the flock screen gives: a
 * date-only value stored at midnight is the previous day in every timezone
 * west of Greenwich, which is all of them here.
 */
export function dateFromInput(value: string): Date | undefined {
  return value === "" ? undefined : new Date(`${value}T12:00:00Z`);
}
