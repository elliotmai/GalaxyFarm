import postgres from "postgres";

import { connectionConfig } from "./client.js";

/**
 * Hive's coop readers, read straight from Hive's Postgres (spec §5.4 "Coop
 * readers").
 *
 * Not this app's database: the RFID readers in the coop report to Hive, and
 * the rows are Hive's. The login (`coop_reader`) can read the readers, visits
 * and tags of one household and add or edit tags; it cannot delete anything
 * or see any other table, so the worst a leaked `HIVE_COOP_DATABASE_URL` does
 * is rename a hen. Plain SQL against a connection string, like everything
 * else here, so it does not care that Hive happens to be hosted on Supabase.
 *
 * The shapes match `@galaxy-farm/module-poultry`'s `CoopSnapshot`
 * structurally; this package does not import modules.
 */

export interface CoopReaderRow {
  readonly name: string;
  readonly role: "door" | "nest";
  readonly lastSeenAt: Date | null;
  readonly lastRssi: number | null;
}

export interface CoopTagRow {
  readonly tag: string;
  readonly label: string | null;
  readonly hen: string | null;
  readonly kind: "band" | "disk";
  readonly active: boolean;
}

export interface CoopEventRow {
  readonly id: number;
  readonly reader: string;
  readonly role: "door" | "nest";
  readonly kind: "tag" | "door" | "boot";
  readonly tag: string | null;
  readonly doorOpen: boolean | null;
  readonly reads: number;
  readonly firstAt: Date;
  readonly lastAt: Date;
}

export interface CoopSource {
  read(
    since: Date,
    limit: number,
  ): Promise<{
    readers: CoopReaderRow[];
    tags: CoopTagRow[];
    events: CoopEventRow[];
    readAt: Date;
  }>;
  /** Add a tag, or change the one with that number. */
  saveTag(tag: CoopTagRow): Promise<void>;
  close(): Promise<void>;
}

/**
 * The household is the login's: Hive's row-level security shows
 * `coop_reader` one household's rows and no other, so the one household its
 * readers belong to is the one it may write tags for. Nothing to configure,
 * and nothing that can point the farm at somebody else's coop.
 */
async function householdOf(sql: postgres.Sql): Promise<string> {
  const rows = await sql<{ householdId: string }[]>`
    select distinct household_id::text as "householdId" from coop.devices limit 2`;
  if (rows.length !== 1 || rows[0] === undefined) {
    throw new Error(`coop: the login sees ${rows.length} households, expected exactly one`);
  }
  return rows[0].householdId;
}

export function createCoopSource(url: string): CoopSource {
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
    async read(since, limit) {
      const id = await householdId();
      const [readers, tags, events] = await Promise.all([
        sql<CoopReaderRow[]>`
          select name, role, last_seen_at as "lastSeenAt", last_rssi as "lastRssi"
          from coop.devices
          where household_id = ${id} and revoked_at is null
          order by name`,
        sql<CoopTagRow[]>`
          select tag, label, hen, kind, active
          from coop.tags
          where household_id = ${id}
          order by tag`,
        sql<CoopEventRow[]>`
          select e.id::int as id, d.name as reader, d.role, e.kind, e.tag,
                 e.door_open as "doorOpen", e.reads, e.first_at as "firstAt", e.last_at as "lastAt"
          from coop.events e
          join coop.devices d on d.id = e.device_id
          where e.household_id = ${id} and e.last_at >= ${since}
          order by e.first_at desc
          limit ${limit}`,
      ]);
      return { readers: [...readers], tags: [...tags], events: [...events], readAt: new Date() };
    },
    async saveTag(tag) {
      const id = await householdId();
      await sql`
        insert into coop.tags (household_id, tag, label, hen, kind, active)
        values (${id}, ${tag.tag}, ${tag.label}, ${tag.hen}, ${tag.kind}, ${tag.active})
        on conflict (household_id, tag) do update
          set label = excluded.label, hen = excluded.hen,
              kind = excluded.kind, active = excluded.active`;
    },
    close: () => sql.end(),
  };
}
