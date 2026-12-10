import { and, eq, isNull } from "drizzle-orm";

import {
  presentText,
  resolveBranding,
  resolveFarmName,
  resolveLandingText,
  type BrandingConfig,
  type LandingText,
} from "@galaxy-farm/core";
import { allTables } from "@galaxy-farm/infra-db";

import { database } from "@/lib/credential-store";
import { withDeadline } from "@/lib/deadline";

/**
 * What the public landing page says, read on the server (spec §5.1, §7).
 *
 * The landing page is public and has no session, so it reads the farm's
 * BrandingConfig straight from Postgres. The read is short-deadlined and
 * never throws: a landing page that will not render because Neon is asleep is
 * a worse outcome than one that shows the shipped words for a while.
 */

/** Shorter than the app-wide deadline: a stranger is waiting on this page. */
export const LANDING_DEADLINE_MS = 3_000;

export interface LandingBranding {
  readonly farmName: string;
  /** Undefined when no business name is set, so the page uses its opening line. */
  readonly businessName: string | undefined;
  readonly landing: LandingText;
}

type Env = Readonly<Record<string, string | undefined>>;

/**
 * A stored or environment value as a trimmed string, or undefined. Accepts
 * anything: a null column, a missing key, or a non-string all mean "not set".
 */
function nonBlank(value: unknown): string | undefined {
  return presentText(value);
}

/**
 * Pure: the page's words from one config (or none) and the environment. Used
 * for both the database result and the fallback when the read fails.
 */
export function landingBrandingFrom(
  config: BrandingConfig | undefined,
  env: Env = {},
): LandingBranding {
  return {
    farmName: resolveFarmName(config, env),
    businessName: nonBlank(config?.businessName) ?? nonBlank(env["NEXT_PUBLIC_BUSINESS_NAME"]),
    landing: resolveLandingText(config),
  };
}

async function loadStoredBranding(): Promise<BrandingConfig | undefined> {
  const db = database();
  const [property] = await db
    .select({ id: allTables.properties.id })
    .from(allTables.properties)
    .where(isNull(allTables.properties.deletedAt))
    .limit(1);
  if (property === undefined) return undefined;

  const rows = await db
    .select()
    .from(allTables.brandingConfigs)
    .where(
      and(
        eq(allTables.brandingConfigs.propertyId, property.id),
        isNull(allTables.brandingConfigs.deletedAt),
      ),
    );
  // Postgres returns null for every unfilled nullable column; the core
  // resolvers treat null like undefined, so the row is passed through as read.
  return resolveBranding(rows as unknown as BrandingConfig[]);
}

/**
 * The landing page's words. Never throws: on any error, or when there is no
 * property yet, it returns the environment names and the shipped text.
 */
export async function readLandingBranding(env: Env = process.env): Promise<LandingBranding> {
  try {
    const config = await withDeadline(
      loadStoredBranding(),
      "landing branding",
      LANDING_DEADLINE_MS,
    );
    return landingBrandingFrom(config, env);
  } catch (error) {
    console.error("[landing:branding]", error);
    return landingBrandingFrom(undefined, env);
  }
}
