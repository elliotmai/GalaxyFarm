import { z } from "zod";

import { baseRecordSchema, type BaseRecord } from "./record.js";

/**
 * The farm name and the business name are global variables, never string
 * literals in code (spec §5.1).
 *
 * Both are undecided today. They are injected into every page title, header,
 * email, PDF, kiosk board, and portal page, so landing on a name later is one
 * settings edit rather than a search-and-replace across the codebase.
 */

export interface BrandingConfig extends BaseRecord {
  readonly farmName: string;
  readonly businessName?: string | undefined;
  readonly tagline?: string | undefined;
  readonly logoKey?: string | undefined;
  readonly landingRegion?: string | undefined;
  readonly landingHeadline?: string | undefined;
  readonly landingSummary?: string | undefined;
  readonly landingLocation?: string | undefined;
}

export const brandingConfigSchema = baseRecordSchema.extend({
  farmName: z.string().min(1).max(80),
  businessName: z.string().min(1).max(80).optional(),
  tagline: z.string().max(160).optional(),
  logoKey: z.string().optional(),
  landingRegion: z.string().max(80).optional(),
  landingHeadline: z.string().max(160).optional(),
  landingSummary: z.string().max(400).optional(),
  landingLocation: z.string().max(80).optional(),
}) as unknown as z.ZodType<BrandingConfig>;

export const FALLBACK_FARM_NAME = "Flying Double M";

/**
 * The one branding config for a property, out of however many exist.
 *
 * There should only ever be one, and the app writes it that way. But the store
 * is local-first: two devices that both go to name the farm while offline each
 * create a row, and both rows arrive. Nothing about that is an error worth
 * showing somebody — it is two people agreeing to do the same thing.
 *
 * So the tie is broken by id rather than by `updatedAt`. Ids are ULIDs, which
 * sort by creation time and never collide, and the point is that every device
 * reaches the same answer without talking to the others. `updatedAt` would
 * make the farm's name depend on who edited last on which clock, and two
 * kiosks could disagree about it indefinitely.
 */
export function resolveBranding(configs: readonly BrandingConfig[]): BrandingConfig | undefined {
  return [...configs].sort((left, right) => left.id.localeCompare(right.id))[0];
}

/**
 * The trimmed value when it is a non-blank string, otherwise undefined.
 *
 * Rows come back from Postgres with `null` in every nullable column that was
 * never filled in, and a column may hold anything the database gives us, so
 * this accepts `unknown`: `null`, `undefined`, a number, a blank or whitespace
 * string all mean "not set". Every read of an optional branding word goes
 * through here rather than calling `.trim()` on the raw column.
 */
export function presentText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

/**
 * Resolve the farm name from config, then environment, then a neutral fallback.
 * Exactly one place decides this.
 */
export function resolveFarmName(
  config: Pick<BrandingConfig, "farmName"> | undefined,
  env: Readonly<Record<string, string | undefined>> = {},
): string {
  return (
    presentText(config?.farmName) ?? presentText(env["NEXT_PUBLIC_FARM_NAME"]) ?? FALLBACK_FARM_NAME
  );
}

export function resolveBusinessName(
  config: Pick<BrandingConfig, "businessName" | "farmName"> | undefined,
  env: Readonly<Record<string, string | undefined>> = {},
): string {
  return (
    presentText(config?.businessName) ??
    presentText(env["NEXT_PUBLIC_BUSINESS_NAME"]) ??
    presentText(config?.farmName) ??
    FALLBACK_FARM_NAME
  );
}

/**
 * Signed liability PDFs keep the business name as it read at signing, because
 * those are immutable legal records — the one deliberate exception to branding
 * propagation (§5.1, §4.5).
 */
export function nameForSignedDocument(snapshotName: string): string {
  return snapshotName;
}
