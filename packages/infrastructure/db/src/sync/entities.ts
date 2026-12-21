import type { PgColumn } from "drizzle-orm/pg-core";
import { getTableColumns } from "drizzle-orm";

import { allTables } from "../schema/index.js";
import type { RecordTable } from "../repositories/postgres-repository.js";

/**
 * Which entity names a patch may name.
 *
 * The entity in a patch is a string off the wire, so it is resolved against
 * this closed list rather than used to index anything.
 */

/**
 * Tables that never sync, and why.
 *
 * Two kinds, and the second matters more than it looks:
 *
 * - **Bookkeeping.** `syncAudit` is the append-only change log and
 *   `syncFieldMeta` holds per-field write times. A patch naming either would
 *   be a device writing its own audit trail.
 * - **Credentials.** `users` carries a password hash and `kioskDevices`
 *   carries a device token hash. Sync copies rows to every device, and an
 *   IndexedDB store on a phone in a barn is not where either belongs — a lost
 *   phone would be a copy of every credential on the property. Users are
 *   administered through the server, not replicated to it. `breederLinks`
 *   carries a link token hash, the same thing again.
 */
const NOT_SYNCED = new Set([
  "syncAudit",
  "syncFieldMeta",
  "syncPurges",
  "users",
  "kioskDevices",
  "breederLinks",
]);

/**
 * Tables that are not entities at all — no CRUD, no repository, no search.
 * `syncPurges` is pulled, but by `pullSince` as `PURGES_ENTITY`, never as a store.
 */
export const BOOKKEEPING_TABLES: readonly string[] = ["syncAudit", "syncFieldMeta", "syncPurges"];

/**
 * Tables a migration creates that `allTables` never names — the SQL name, not
 * the camelCase key, because these are checked against `pg_tables` directly.
 *
 * Three of them (spec §4.3, §4.4, §6). Every other table in this schema is
 * reachable as a `Repository` and carries the §5 base columns —
 * `id`, `propertyId`, the soft-delete trio — because every other table is a
 * record something on the farm did. This one is not: a single scrypt hash per
 * property, gating one Elevated-tier action. Giving it `id`/tombstone columns
 * it would never use, or a `Repository` nothing would ever call, would be
 * machinery for machinery's sake — and worse, it would put the hash one
 * `repositoryFor` typo away from being handed to a device. Kept off
 * `allTables` entirely is what makes that impossible rather than merely
 * unlikely, at the cost of being invisible to the checks that assume every
 * live table is an entity — `tests/migrations.test.ts` names this list
 * explicitly rather than silently passing an empty one.
 *
 * `push_subscriptions` and `notification_settings` joined it with web push
 * (§6). The first holds the keys a push payload is encrypted to, which is the
 * same argument `kiosk_pins` makes and just as final: a subscription
 * replicated to a barn screen is the owner's notifications readable from the
 * barn. The second is not secret at all — it is simply read on the server at
 * the moment something is sent, by a screen that sends nothing, so a copy on
 * every device would be one person's preferences on everybody's phone.
 *
 * `wander_connections` joined it with the travel connector (§5.10) on the
 * strongest version of the `kiosk_pins` argument yet. Its token is not scoped
 * to the one trip the farm follows — it reads *every* trip its owner is on, in
 * another app entirely — so a copy on a barn screen is the owner's whole
 * travel history readable from an unlocked feed room. The trip it pulls is a
 * `trips` row and syncs normally; the credential that fetched it never leaves
 * the server.
 *
 * `api_tokens` joined it with connected apps (§4.3): the SHA-256 of a bearer
 * token another app holds. A hash rather than the token, but still nothing a
 * barn screen has any business holding — and the app it belongs to reads
 * through the server, never through sync.
 *
 * `kitchen_egg_links` and `kitchen_egg_sends` joined it with eggs to the
 * kitchen (§4.3): the server's record of which egg logs KitchenHub has
 * acknowledged. Bookkeeping about a connected app, of no use to a device.
 *
 * `service_requests` joined it with the customer portal (§5.7): what one
 * customer asked the farm for, in their own words. The portal and the
 * requests page read it on the server; no barn screen should hold it.
 *
 * `egg_orders` joined it with the public egg order page: a stranger's name
 * and town and what they asked for, read on the server only.
 *
 * `customer_contacts` joined it with the customer flow (§5.7): the farm's
 * notes from calling a customer. Read on the Customers page, on the server.
 * `office_notes` is the ZNT office whiteboard (§5.2), read and written on the
 * server for the office screen and the ZNT page.
 *
 * `office_ink` is what is drawn on that whiteboard with a stylus, one row a
 * property, read and written on the server.
 *
 * `reminder_sends` joined it with the reminder job: which notices have gone
 * out already. The job's own memory, read by nothing else.
 *
 * `tank_scales` joined it with the scales under the semen tanks: each one's
 * key hash, calibration and running state, read and written on the server.
 */
export const UNTRACKED_TABLES: readonly string[] = [
  "kiosk_pins",
  "push_subscriptions",
  "notification_settings",
  "wander_connections",
  "api_tokens",
  "kitchen_egg_links",
  "kitchen_egg_sends",
  "service_requests",
  "egg_orders",
  "egg_settings",
  "form_submissions",
  "customer_contacts",
  "office_notes",
  "office_ink",
  "reminder_sends",
  "tank_scales",
];

export const SYNCED_ENTITIES: readonly string[] = Object.keys(allTables).filter(
  (name) => !NOT_SYNCED.has(name),
);

/** Everything a repository exists for — everything except pure bookkeeping. */
export const REPOSITORY_TABLES: readonly string[] = Object.keys(allTables).filter(
  (name) => !BOOKKEEPING_TABLES.includes(name),
);

export function tableFor(entity: string): RecordTable | undefined {
  if (!SYNCED_ENTITIES.includes(entity)) return undefined;
  return allTables[entity as keyof typeof allTables] as RecordTable;
}

export function columnsFor(table: RecordTable): Record<string, PgColumn> {
  return getTableColumns(table) as Record<string, PgColumn>;
}

/**
 * Which of a table's fields are timestamps, asked of the schema.
 *
 * Not guessed from the name. A patch arrives as JSON, where a `Date` is a
 * string, and drizzle's `timestamp({ mode: "date" })` writer calls
 * `value.toISOString()` — so a string reaching it throws
 * `value.toISOString is not a function`, the entry is rejected, and it is
 * rejected again on every retry because the next attempt sends the same
 * string. The queue grows and nothing ever leaves the device.
 *
 * That is exactly what happened. The client revived by field name, on a stated
 * convention that "every timestamp column is `*_at` or `*Date`" — and the
 * schema has `date`, `dob`, `performed_on`, `period_from` and `period_to`,
 * none of which match. Reading `dataType` off the column instead cannot drift
 * from the schema, because it *is* the schema.
 */
export function dateFieldsOf(table: RecordTable): Set<string> {
  return new Set(
    Object.entries(columnsFor(table))
      .filter(([, column]) => column.dataType === "date")
      .map(([field]) => field),
  );
}
