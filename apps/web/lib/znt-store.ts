import type { Animal, FeedingPlan, OutboxEntry, Task, Ulid } from "@galaxy-farm/core";
import {
  createZntSource,
  repositoryFor,
  type Database,
  type ZntSource,
} from "@galaxy-farm/infra-db";
import type { FeedType } from "@galaxy-farm/module-feed";

import {
  herdFromDocs,
  isLinkedTripKey,
  tripPounds,
  zntFeedingId,
  type ZntHerd,
  type ZntLink,
} from "@/lib/znt-herd";

/**
 * GalaxyFarm's link to ZNT, server side.
 *
 * `HIVE_ZNT_DATABASE_URL` is a Postgres connection string for Hive's
 * `znt_farm` login (server-only). Unset, nothing about ZNT shows and nothing
 * else changes. `HIVE_ZNT_PROPERTY_ID`, when set, names the one property the
 * herd grazes; unset, every property sees it, which is right while there is
 * one.
 */

export interface ZntConfig {
  readonly url: string;
  readonly propertyId: string | undefined;
}

export function zntConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): ZntConfig | undefined {
  const url = env["HIVE_ZNT_DATABASE_URL"]?.trim();
  if (url === undefined || !/^postgres(ql)?:\/\//.test(url)) return undefined;
  return { url, propertyId: env["HIVE_ZNT_PROPERTY_ID"]?.trim() || undefined };
}

export const zntServes = (config: ZntConfig, propertyId: string): boolean =>
  config.propertyId === undefined || config.propertyId === propertyId;

let source: { url: string; source: ZntSource } | undefined;

export function zntSource(config: ZntConfig): ZntSource {
  if (source?.url !== config.url) {
    void source?.source.close();
    source = { url: config.url, source: createZntSource(config.url) };
  }
  return source.source;
}

/** Re-read at most this often; the head count changes when a trailer comes in. */
const FRESH_MS = 30_000;
/** After a failed read, wait this long before trying ZNT again, so a ZNT outage never holds up the farm's own writes. */
const BACK_OFF_MS = 60_000;
let last: { at: number; herd: ZntHerd } | undefined;
let failedAt: number | undefined;

/** The herd for this property, or nothing when the farm is not linked or ZNT is unreachable. */
export async function serverZntHerd(propertyId: string): Promise<ZntHerd | undefined> {
  const config = zntConfig();
  if (config === undefined || !zntServes(config, propertyId)) return undefined;
  if (last !== undefined && Date.now() - last.at < FRESH_MS) return last.herd;
  if (failedAt !== undefined && Date.now() - failedAt < BACK_OFF_MS) return last?.herd;
  try {
    const herd = herdFromDocs(await zntSource(config).read());
    last = { at: Date.now(), herd };
    failedAt = undefined;
    return herd;
  } catch (error) {
    failedAt = Date.now();
    console.error("[znt:read]", error instanceof Error ? error.message : error);
    return last?.herd;
  }
}

export async function saveZntLink(propertyId: string, link: ZntLink): Promise<void> {
  const config = zntConfig();
  if (config === undefined || !zntServes(config, propertyId))
    throw new Error("ZNT is not connected");
  await zntSource(config).saveSettings({ ...link });
  last = undefined;
  failedAt = undefined;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Ticks this old are left as they are: last week's feedings are history. */
const LOOK_BACK_DAYS = 14;

/** The day a feeding key is for: its last segment, YYYY-MM-DD. */
function dayOfKey(key: string): Date | undefined {
  const match = /:(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (match === null) return undefined;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
}

const touchesTasks = (entries: readonly OutboxEntry[]): boolean =>
  entries.some((entry) => entry.patch.entity === "tasks");

/**
 * Make ZNT's feedings match this farm's ticks of the linked trip.
 *
 * A tick that has no feeding in ZNT gets one (the pounds that went out on
 * that trip, the head fed); an untick, or a deleted tick, takes its feeding
 * back, even when the link has since moved to another pasture or time. While
 * ZNT has no breeding cattle on the place nothing is recorded: the farm's own
 * cattle alone are not ZNT's feed. A tick caught up later (ZNT was down when
 * it was made) is worked out from the herd and plans as they are now, which
 * can differ from that day's by a trailer's worth of head. Idempotent and keyed by the chore, so it is safe to run after every
 * write, from every writer, and again on a retry. A failure is logged and
 * never costs the farm its write: the next write or read tries again.
 */
export async function syncZntFeedings(
  db: Database,
  propertyId: string,
  entries?: readonly OutboxEntry[],
): Promise<{ added: number; removed: number } | undefined> {
  if (entries !== undefined && !touchesTasks(entries)) return undefined;
  const config = zntConfig();
  if (config === undefined || !zntServes(config, propertyId)) return undefined;
  try {
    const herd = await serverZntHerd(propertyId);
    const link = herd?.link;
    if (herd === undefined || link === undefined) return undefined;

    const query = { propertyId: propertyId as Ulid };
    const since = Date.now() - LOOK_BACK_DAYS * DAY_MS;
    // Every pasture-trip tick in the window, so a feeding written under an
    // earlier link is still taken back when its tick is undone.
    const tripTicks = (
      await repositoryFor<Task>(db, "tasks").list({ ...query, includeDeleted: true })
    ).filter(
      (task) =>
        (task.sourceKey?.startsWith("feeding:zone:") ?? false) &&
        (dayOfKey(task.sourceKey ?? "")?.getTime() ?? 0) >= since,
    );
    if (tripTicks.length === 0) return { added: 0, removed: 0 };
    const ticks = tripTicks.filter((task) => isLinkedTripKey(task.sourceKey, link));

    const zntSide = zntSource(config);
    const written = new Set(
      await zntSide.feedingsWritten(tripTicks.map((task) => zntFeedingId(task.sourceKey ?? ""))),
    );
    const done = (task: Task) =>
      task.completedAt !== undefined && task.completedAt !== null && task.deletedAt === undefined;
    const doneKeys = new Set(tripTicks.filter(done).map((task) => task.sourceKey));

    const toAdd =
      herd.breedingHead > 0
        ? ticks.filter((task) => done(task) && !written.has(zntFeedingId(task.sourceKey ?? "")))
        : [];
    // Two rows can answer one trip (a tick, an untick, a tick again on another device).
    const toRemove = [...written].filter((id) => !doneKeys.has(id.slice(3)));

    if (toAdd.length > 0) {
      const [plans, feeds, animals] = await Promise.all([
        repositoryFor<FeedingPlan>(db, "feedingPlans").list(query),
        repositoryFor<FeedType>(db, "feedTypes").list(query),
        repositoryFor<Animal>(db, "animals").list(query),
      ]);
      for (const task of toAdd) {
        const key = task.sourceKey ?? "";
        const date = dayOfKey(key);
        if (date === undefined) continue;
        const amount = tripPounds({ plans, herd, feeds, animals, date });
        if (amount === undefined || amount.lbs <= 0) continue;
        await zntSide.recordFeeding({
          id: zntFeedingId(key),
          lbs: amount.lbs,
          cattleCount: amount.head,
          at: task.completedAt ?? new Date(),
          feedingType: link.timeOfDay,
        });
      }
    }
    // crud-guard: allow-unconfirmed — mirrors an untick the person already made; it removes only this app's own gf- copy in ZNT.
    if (toRemove.length > 0) await zntSide.removeFeedings(toRemove);
    if (toAdd.length > 0 || toRemove.length > 0) last = undefined;
    return { added: toAdd.length, removed: toRemove.length };
  } catch (error) {
    console.error("[znt:feedings]", error instanceof Error ? error.message : error);
    return undefined;
  }
}
