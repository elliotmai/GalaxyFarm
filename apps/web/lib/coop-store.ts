import { createCoopSource, type CoopSource } from "@galaxy-farm/infra-db";

/**
 * Where the coop readers are read from (spec §5.4 "Coop readers").
 *
 * `HIVE_COOP_DATABASE_URL` is a Postgres connection string for Hive's
 * `coop_reader` login (server-only). Unset, the Coop screen says the readers
 * are not connected and nothing else changes. `HIVE_COOP_PROPERTY_ID`, when
 * set, names the one farm property the coop belongs to; unset, every property
 * sees it, which is right while there is one.
 */

/** How far back the screen reads: a week of visits is a hen's history. */
export const COOP_HISTORY_DAYS = 7;
/** A week of a busy flock is a few thousand visits; this caps a runaway reader. */
export const COOP_EVENT_LIMIT = 3000;

export interface CoopConfig {
  readonly url: string;
  readonly propertyId: string | undefined;
}

export function coopConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): CoopConfig | undefined {
  const url = env["HIVE_COOP_DATABASE_URL"]?.trim();
  if (url === undefined || !/^postgres(ql)?:\/\//.test(url)) return undefined;
  const propertyId = env["HIVE_COOP_PROPERTY_ID"]?.trim() || undefined;
  return { url, propertyId };
}

/** Is the coop this property's? */
export function coopServes(config: CoopConfig, propertyId: string): boolean {
  return config.propertyId === undefined || config.propertyId === propertyId;
}

let source: { url: string; source: CoopSource } | undefined;

/** One connection per function instance, reopened if the setting changes. */
export function coopSource(config: CoopConfig): CoopSource {
  if (source?.url !== config.url) {
    void source?.source.close();
    source = { url: config.url, source: createCoopSource(config.url) };
  }
  return source.source;
}
