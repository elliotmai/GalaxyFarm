import { and, eq, inArray } from "drizzle-orm";

import type { FileStorage, OutboxEntry, Ulid } from "@galaxy-farm/core";
import { attachments, type Database } from "@galaxy-farm/infra-db";

/**
 * The photo files behind attachments a push is about to delete for good.
 *
 * Read before the push, because the purge removes the row that names the file.
 * A key is only trusted when it is this farm's and ends in the attachment's own
 * id: the device wrote it, and a key pointing at another farm's or another
 * photo's file must not get that file deleted.
 */
export async function photoKeysToPurge(
  db: Database,
  propertyId: Ulid,
  entries: readonly OutboxEntry[],
): Promise<Map<Ulid, string>> {
  const ids = entries
    .filter((entry) => entry.operation === "purge" && entry.patch.entity === "attachments")
    .map((entry) => entry.patch.recordId);
  const keys = new Map<Ulid, string>();
  if (ids.length === 0) return keys;

  const rows = await db
    .select({ id: attachments.id, key: attachments.key })
    .from(attachments)
    .where(and(eq(attachments.propertyId, propertyId), inArray(attachments.id, ids)));

  for (const row of rows) {
    const last = row.key.split("/").pop() ?? "";
    const ours = row.key.startsWith(`${propertyId}/`) && last.split(".")[0] === row.id;
    if (ours) keys.set(row.id as Ulid, row.key);
  }
  return keys;
}

/**
 * Deletes the files of the purges the server accepted.
 *
 * A file that will not delete is logged, not reported to the device: the
 * record is already gone everywhere, and a stray file costs storage, not data.
 */
export async function removePurgedPhotos(
  storage: FileStorage | undefined,
  keys: ReadonlyMap<Ulid, string>,
  entries: readonly OutboxEntry[],
  accepted: readonly Ulid[],
): Promise<void> {
  if (storage === undefined || keys.size === 0) return;
  const done = new Set(accepted);

  for (const entry of entries) {
    const key = keys.get(entry.patch.recordId);
    if (key === undefined || !done.has(entry.id) || entry.operation !== "purge") continue;
    try {
      // crud-guard: allow-unconfirmed — removes the file of a photo whose delete-for-good was already confirmed
      await storage.delete(key);
    } catch (error) {
      console.error("[photos:purge] could not delete a photo file", error);
    }
  }
}
