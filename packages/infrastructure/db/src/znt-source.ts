import postgres from "postgres";

import { connectionConfig } from "./client.js";

/**
 * ZNT's herd, read straight from Hive's Postgres.
 *
 * ZNT (the breeding app) keeps the client cattle that come for a breeding
 * group, and the cubes they eat, in Hive's database as JSON records
 * (`znt.docs`). GalaxyFarm logs in as `znt_farm`, which sees one household's
 * cattle, owners, breeding groups and feed records, keeps one settings record
 * of its own, and may only add or take back the feedings it wrote itself
 * (ids starting `gf-`). Plain SQL against a connection string, like the coop.
 */

export interface ZntDoc {
  readonly collection: string;
  readonly id: string;
  readonly data: Record<string, unknown>;
}

export interface ZntFeedingInput {
  /** `gf-` and the ticked chore's key: one feeding per tick, whatever retries. */
  readonly id: string;
  readonly lbs: number;
  readonly cattleCount: number;
  readonly at: Date;
  readonly feedingType: string;
}

export interface ZntSource {
  /** Cattle, owners, breeding groups, cubes bought and fed, and the link settings. */
  read(): Promise<ZntDoc[]>;
  /** The ids of the feedings this farm wrote, among the given ones. */
  feedingsWritten(ids: readonly string[]): Promise<string[]>;
  recordFeeding(feeding: ZntFeedingInput): Promise<void>;
  removeFeedings(ids: readonly string[]): Promise<void>;
  saveSettings(settings: Record<string, unknown>): Promise<void>;
  close(): Promise<void>;
}

const READ = ["cattle", "groups", "sessions", "cubesRecords", "purchases", "settings"];

async function householdOf(sql: postgres.Sql): Promise<string> {
  const rows = await sql<{ householdId: string }[]>`
    select distinct household_id::text as "householdId" from znt.docs limit 2`;
  if (rows.length !== 1 || rows[0] === undefined) {
    throw new Error(`znt: the login sees ${rows.length} households, expected exactly one`);
  }
  return rows[0].householdId;
}

export function createZntSource(url: string): ZntSource {
  const sql = postgres(url, { ...connectionConfig({ connectTimeoutSeconds: 10 }) });
  let household: Promise<string> | undefined;
  const householdId = () => {
    household ??= householdOf(sql).catch((error: unknown) => {
      household = undefined;
      throw error;
    });
    return household;
  };

  return {
    async read() {
      const rows = await sql<ZntDoc[]>`
        select collection, id, data from znt.docs
        where collection in ${sql(READ)}
          and (collection <> 'settings' or id in ('galaxyfarm'))`;
      return [...rows];
    },
    async feedingsWritten(ids) {
      if (ids.length === 0) return [];
      const rows = await sql<{ id: string }[]>`
        select id from znt.docs where collection = 'cubesRecords' and id in ${sql([...ids])}`;
      return rows.map((row) => row.id);
    },
    async recordFeeding(feeding) {
      if (!feeding.id.startsWith("gf-")) throw new Error("znt: a farm feeding id starts gf-");
      const id = await householdId();
      const data = {
        id: feeding.id,
        amount: feeding.lbs,
        unit: "lbs",
        cattleCount: feeding.cattleCount,
        feedingType: feeding.feedingType,
        source: "galaxyfarm",
        timestamp: { $ts: feeding.at.getTime() },
      };
      await sql`
        insert into znt.docs (household_id, collection, id, data)
        values (${id}, 'cubesRecords', ${feeding.id}, ${sql.json(data)})
        on conflict (household_id, collection, id) do nothing`;
    },
    async removeFeedings(ids) {
      const ours = ids.filter((id) => id.startsWith("gf-"));
      if (ours.length === 0) return;
      await sql`delete from znt.docs where collection = 'cubesRecords' and id in ${sql(ours)}`;
    },
    async saveSettings(settings) {
      const id = await householdId();
      const data = { ...settings, id: "galaxyfarm" };
      await sql`
        insert into znt.docs (household_id, collection, id, data)
        values (${id}, 'settings', 'galaxyfarm', ${sql.json(data)})
        on conflict (household_id, collection, id) do update set data = excluded.data`;
    },
    close: () => sql.end(),
  };
}
