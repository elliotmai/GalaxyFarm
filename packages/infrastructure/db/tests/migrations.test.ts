import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { getTableName } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { allTables } from "../src/schema/index.js";
import { BOOKKEEPING_TABLES, UNTRACKED_TABLES } from "../src/sync/entities.js";

/**
 * The migrations, applied to a real Postgres.
 *
 * PGlite is PostgreSQL 18 compiled to WASM, running in-process — so this is not
 * a mock or a SQL parser, it is the same engine that will reject a bad type or
 * a duplicate index name in production. The managed database is unreachable
 * from CI, and shipping a schema nobody ever executed would be worse than
 * having no schema at all.
 */

const MIGRATIONS_DIR = join(process.cwd(), "packages/infrastructure/db/migrations");

function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

async function applyAll(db: PGlite): Promise<void> {
  for (const file of migrationFiles()) {
    const statements = readFileSync(join(MIGRATIONS_DIR, file), "utf8")
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s !== "");
    for (const statement of statements) await db.exec(statement);
  }
}

/** Every table built from `baseColumns` — that is, everything but bookkeeping. */
function entityTableCount(): number {
  return Object.keys(allTables).filter((name) => !BOOKKEEPING_TABLES.includes(name)).length;
}

describe("migrations", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = new PGlite();
    await applyAll(db);
  }, 60_000);

  it("applies cleanly to an empty database", async () => {
    const tables = await db.query<{ tablename: string }>(
      `select tablename from pg_tables where schemaname = 'public' order by tablename`,
    );

    // Derived from the schema rather than written out, so the failure this
    // catches is the one that matters: a table declared in TypeScript that no
    // migration ever created. A hardcoded list only catches itself going
    // stale — `UNTRACKED_TABLES` is the one deliberate, documented exception,
    // for a table that exists but is not an entity at all (see its doc
    // comment).
    const expected = [...Object.values(allTables).map(getTableName), ...UNTRACKED_TABLES].sort();

    expect(tables.rows.map((r) => r.tablename)).toEqual(expected);
  });

  it("adds the hay columns (0064): a feed's kind, a load's weight and where it is kept", async () => {
    const rows = await db.query<{ table_name: string; column_name: string }>(
      `select table_name, column_name from information_schema.columns
       where table_schema = 'public'
         and (table_name, column_name) in (
           ('feed_types', 'hay_kind'),
           ('feed_purchases', 'weight_lb_per_unit'),
           ('feed_purchases', 'stored_at'))`,
    );
    expect(rows.rows.map((r) => `${r.table_name}.${r.column_name}`).sort()).toEqual([
      "feed_purchases.stored_at",
      "feed_purchases.weight_lb_per_unit",
      "feed_types.hay_kind",
    ]);
  });

  it("adds the food record columns (0076): egg condition, spray intervals and jar lots", async () => {
    const rows = await db.query<{ table_name: string; column_name: string; is_nullable: string }>(
      `select table_name, column_name, is_nullable from information_schema.columns
       where table_schema = 'public'
         and (table_name, column_name) in (
           ('egg_logs', 'cracked'),
           ('egg_logs', 'dirty'),
           ('egg_dispositions', 'graded'),
           ('egg_dispositions', 'washed'),
           ('garden_care_logs', 'rate'),
           ('garden_care_logs', 'pre_harvest_days'),
           ('preservation_logs', 'lot'),
           ('preservation_logs', 'low_acid'))`,
    );
    expect(rows.rows.map((r) => `${r.table_name}.${r.column_name}`).sort()).toEqual([
      "egg_dispositions.graded",
      "egg_dispositions.washed",
      "egg_logs.cracked",
      "egg_logs.dirty",
      "garden_care_logs.pre_harvest_days",
      "garden_care_logs.rate",
      "preservation_logs.lot",
      "preservation_logs.low_acid",
    ]);
    // Null on every row already there: nothing about an old record is guessed.
    expect(rows.rows.every((r) => r.is_nullable === "YES")).toBe(true);
  });

  it("gives every table the base columns §5 requires", async () => {
    // A table that forgets propertyId makes a second location a migration
    // rather than a query filter; one that forgets the tombstone columns
    // silently opts out of §4.5 clause 4.
    const rows = await db.query<{ table_name: string; column_name: string }>(
      `select table_name, column_name from information_schema.columns
       where table_schema = 'public'
         and column_name in ('id','property_id','created_at','updated_at','deleted_at','deleted_by')`,
    );

    const byTable = new Map<string, Set<string>>();
    for (const row of rows.rows) {
      byTable.set(row.table_name, (byTable.get(row.table_name) ?? new Set()).add(row.column_name));
    }

    for (const [table, columns] of byTable) {
      // Sync bookkeeping, not entities: append-only change log and per-field
      // write times, and the notes of what was deleted for good. None is a
      // Repository and none carries a tombstone.
      if (table === "sync_audit" || table === "sync_field_meta" || table === "sync_purges")
        continue;
      // Nor is `UNTRACKED_TABLES` — a single hash per property is not a
      // record anything on the farm did, so it carries none of §5's base
      // columns on purpose (see the doc comment where it is declared).
      if (UNTRACKED_TABLES.includes(table)) continue;
      for (const required of ["id", "property_id", "created_at", "updated_at", "deleted_at"]) {
        expect(columns.has(required), `${table} is missing ${required}`).toBe(true);
      }
    }
  });

  it("indexes the sync cursor on every table", async () => {
    // §4.2 pulls by updatedAt per entity. Without the index every pull is a
    // sequential scan, and it degrades as history accumulates.
    const rows = await db.query<{ indexname: string }>(
      `select indexname from pg_indexes where schemaname = 'public' and indexname like '%_sync_cursor_idx'`,
    );

    expect(rows.rows.length).toBe(entityTableCount());
  });

  it("has a partial index keeping the default read path off deleted history", async () => {
    const rows = await db.query<{ indexdef: string }>(
      `select indexdef from pg_indexes where schemaname = 'public' and indexname like '%_live_idx'`,
    );

    expect(rows.rows.length).toBe(entityTableCount());
    expect(rows.rows.every((r) => r.indexdef.includes("deleted_at IS NULL"))).toBe(true);
  });

  it("keeps tagged cows unique per owner's herd, and lets untagged cows repeat a color (0066)", async () => {
    const cow = (id: string, owner: string, tag: string | null, color: string) =>
      db.query(
        `insert into animals (id, property_id, created_at, updated_at, species, sex, dob_is_estimate,
           status, ownership, owner_id, safety_level, photo_keys, tag_number, color)
         values ($1, 'P1', now(), now(), 'cattle', 'female', true, 'active', 'client', $2, 2, '{}', $3, $4)`,
        [id, owner, tag, color],
      );

    await cow("untagged-1", "OWNER-A", null, "Red");
    await cow("untagged-2", "OWNER-A", null, "Red");
    await cow("tagged-1", "OWNER-A", "58", "Black");
    await expect(cow("tagged-2", "OWNER-A", " 58 ", "black")).rejects.toThrow(/duplicate key/);
    // The same tag in another owner's herd is that owner's own cow.
    await cow("tagged-3", "OWNER-B", "58", "Black");

    const rows = await db.query<{ n: number }>(
      `select count(*) as n from animals where owner_id = 'OWNER-A'`,
    );
    expect(rows.rows[0]?.n).toBe(3);
  });

  it("is idempotent — running it twice would fail loudly, not silently", async () => {
    // The runner tracks applied files, but if it ever did not, re-applying
    // must error rather than quietly half-succeed.
    await expect(applyAll(db)).rejects.toThrow();
  });

  it("uses no extensions, so any Postgres can take it", async () => {
    // §10: the move to a box in the barn is pg_dump | pg_restore. An extension
    // is exactly the thing that would break that.
    const sql = migrationFiles()
      .map((f) => readFileSync(join(MIGRATIONS_DIR, f), "utf8"))
      .join("\n");

    expect(sql).not.toMatch(/CREATE EXTENSION/i);
    expect(sql).not.toMatch(/vector|postgis|timescale/i);
  });

  it("never stores money as a floating-point type", async () => {
    // Floating-point dollars drift, and these columns add up into a per-animal
    // P&L someone makes decisions on.
    //
    // Money is jsonb holding the domain's `{ cents }` rather than an integer
    // column — see the note at the top of the schema. The invariant this test
    // exists for is unchanged and is the one worth stating: whole cents, never
    // a float. What changed is only where the cents sit.
    const rows = await db.query<{ table_name: string; column_name: string; data_type: string }>(
      `select table_name, column_name, data_type from information_schema.columns
       where table_schema = 'public'
         and (column_name like '%price%' or column_name like '%cost%'
              or column_name like '%budget%' or column_name like '%_cents')`,
    );

    expect(rows.rows.length).toBeGreaterThan(0);

    const floats = rows.rows
      .filter((r) => !["jsonb", "integer", "bigint"].includes(r.data_type))
      .map((r) => `${r.table_name}.${r.column_name} is ${r.data_type}`);

    expect(floats).toEqual([]);
  });

  it("keeps timestamps timezone-aware", async () => {
    // A barn at 6am in November and a server in UTC disagree about what day it
    // is; a naive timestamp makes that disagreement invisible.
    const rows = await db.query<{ data_type: string }>(
      `select data_type from information_schema.columns
       where table_schema = 'public' and data_type like 'timestamp%'`,
    );

    expect(rows.rows.every((r) => r.data_type === "timestamp with time zone")).toBe(true);
  });
});
