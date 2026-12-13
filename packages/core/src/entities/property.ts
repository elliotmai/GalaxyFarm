import { z } from "zod";

import { safetyLabelOverridesSchema } from "../value-objects/safety-level.js";
import { usStateSchema, type UsState } from "../value-objects/us-state.js";
import { watchSettingsSchema, type WatchSettings } from "../weather/watch-settings.js";
import { PAPER_KINDS, type PaperKind } from "./paper.js";
import { baseRecordSchema, type BaseRecord } from "./record.js";

/**
 * The place. Everything else hangs off `propertyId`, so a second location later
 * is a query filter rather than a migration (spec §5).
 */

/** The rectangle a cached aerial covers, in the coordinates pens are stored in. */
export interface GeoImageryBounds {
  readonly south: number;
  readonly west: number;
  readonly north: number;
  readonly east: number;
}

export interface Property extends BaseRecord {
  readonly name: string;
  readonly address?: string | undefined;
  readonly timezone: string;
  /** USDA hardiness zone. Auto-suggested from ZIP, always editable (§5.1). */
  readonly growingZone?: string | undefined;
  /**
   * The farm's own average last spring and first fall frost, "MM-DD".
   *
   * The zone gives a regional average; a farm that has kept a thermometer
   * knows its own, and every planting date in the garden follows from these.
   */
  readonly lastFrost?: string | undefined;
  readonly firstFrost?: string | undefined;
  readonly latitude?: number | undefined;
  readonly longitude?: number | undefined;
  /** R2 key for the cached NAIP aerial used offline and on kiosks (§8). */
  readonly offlineImageryKey?: string | undefined;
  /**
   * The ground that image covers.
   *
   * Stored beside the key because an aerial photograph without its extent is a
   * picture, not a map: nothing in the pixels says which ground they show, and
   * pens drawn over an image placed by guesswork would be worse than pens
   * drawn over nothing. Both fields are set together or neither is — the key
   * alone is an image the editor cannot place.
   */
  readonly offlineImageryBounds?: GeoImageryBounds | undefined;
  /**
   * Renamed safety levels (§5.1: "five levels with configurable labels").
   *
   * Keys are the level as a string because this is stored as JSON, where an
   * object key is a string whatever it started as. `resolveSafetyLabels` reads
   * it; nothing else should index it directly.
   */
  readonly safetyLevelLabels?: Record<string, string> | undefined;
  /**
   * §6's watch thresholds, per-trigger opt-out and lead time.
   *
   * Stored partial and merged over the defaults by `resolveWatchSettings`, so
   * adding a threshold in a later version does not reset the ones somebody had
   * already tuned.
   */
  readonly watchSettings?: WatchSettings | undefined;
  /**
   * The state the farm is in. A show or a sale in any other state is a trip
   * across a state line, which is what asks for papers (CATTLE-R9).
   */
  readonly state?: UsState | undefined;
  /**
   * The vet's list: what an animal needs in hand before she leaves the state
   * (the owner, 2026-12-10: "the vet's list, stored once per farm"). Unset
   * means a health paper alone; see `travelPapersOf`.
   */
  readonly travelPapers?: readonly PaperKind[] | undefined;
}

/** What the farm asks for until its vet's list says otherwise: the health paper. */
export const DEFAULT_TRAVEL_PAPERS: readonly PaperKind[] = ["cvi"];

/** The vet's list in the order the kinds are always shown in. */
export function travelPapersOf(property: Pick<Property, "travelPapers"> | undefined): PaperKind[] {
  const chosen = property?.travelPapers ?? DEFAULT_TRAVEL_PAPERS;
  return PAPER_KINDS.filter((kind) => chosen.includes(kind));
}

export const propertySchema = baseRecordSchema.extend({
  name: z.string().min(1, "A property needs a name").max(120),
  address: z.string().max(300).optional(),
  timezone: z.string().min(1),
  growingZone: z
    .string()
    .regex(/^\d{1,2}[ab]?$/i, "Growing zone looks like 8b")
    .optional(),
  lastFrost: z
    .string()
    .regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "A date like 03-25")
    .optional(),
  firstFrost: z
    .string()
    .regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "A date like 11-10")
    .optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  offlineImageryKey: z.string().optional(),
  offlineImageryBounds: z
    .object({
      south: z.number().min(-90).max(90),
      west: z.number().min(-180).max(180),
      north: z.number().min(-90).max(90),
      east: z.number().min(-180).max(180),
    })
    // A rectangle with its corners the wrong way round places the image
    // inside-out, and the pens land somewhere plausible-looking and wrong.
    .refine((bounds) => bounds.north > bounds.south, {
      message: "The north edge has to be north of the south edge",
    })
    .refine((bounds) => bounds.east > bounds.west, {
      message: "The east edge has to be east of the west edge",
    })
    .optional(),
  safetyLevelLabels: safetyLabelOverridesSchema.optional(),
  watchSettings: watchSettingsSchema.optional(),
  state: usStateSchema.optional(),
  travelPapers: z.array(z.enum(PAPER_KINDS)).max(PAPER_KINDS.length).optional(),
}) as unknown as z.ZodType<Property>;

/** Weather and calving watch need coordinates; nothing else does (§6). */
export function hasCoordinates(
  property: Pick<Property, "latitude" | "longitude">,
): property is Pick<Property, "latitude" | "longitude"> & { latitude: number; longitude: number } {
  // A number, not merely present: a database row reads an unset column as
  // `null`, and a forecast asked for at "null, null" is a 400 from the
  // provider that reads as an outage rather than "set the coordinates".
  return typeof property.latitude === "number" && typeof property.longitude === "number";
}
