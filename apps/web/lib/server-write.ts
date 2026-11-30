import {
  diff,
  encodeUlid,
  systemClock,
  type FieldValue,
  type OutboxOperation,
  type Ulid,
} from "@galaxy-farm/core";
import type { Database } from "@galaxy-farm/infra-db";

import { applyPushAndMark } from "@/lib/change-stamp";

/**
 * Writing synced records from the server, the way a device would.
 *
 * The customer portal and the Customers page change animals, profiles,
 * contacts and drop-offs on the server, and every barn screen has to hear
 * about it on its next pull. So each write goes through the push path, as one
 * batch, stamped with who made it.
 */

export interface RecordWrite {
  readonly entity: string;
  readonly operation: OutboxOperation;
  readonly recordId: Ulid;
  /** The record as it stood, for an update or delete. Nothing for a create. */
  readonly before?: object | undefined;
  readonly after: object;
}

export type WriteOutcome = { readonly ok: true } | { readonly ok: false; readonly error: string };

export async function writeRecords(
  db: Database,
  propertyId: Ulid,
  deviceId: string,
  writes: readonly RecordWrite[],
  at: Date,
): Promise<WriteOutcome> {
  let n = 0;
  const next = () => encodeUlid(at.getTime() + n++);
  const entries = writes
    .map((write) => ({
      write,
      changes: diff(
        (write.before ?? {}) as unknown as Record<string, FieldValue>,
        write.after as unknown as Record<string, FieldValue>,
        { at, deviceId },
      ),
    }))
    .filter(({ changes }) => changes.length > 0)
    .map(({ write, changes }) => ({
      id: next(),
      operation: write.operation,
      patch: { entity: write.entity, recordId: write.recordId, changes },
      queuedAt: at,
      deviceId,
      attempts: 0,
    }));
  if (entries.length === 0) return { ok: true };
  const result = await applyPushAndMark(db, entries, {
    propertyId,
    clock: systemClock(),
    ids: { next },
  });
  return result.rejected.length === 0
    ? { ok: true }
    : { ok: false, error: result.rejected[0]?.reason ?? "The farm refused that change." };
}

/** The tombstone fields a delete sets, on top of the record as it stood. */
export function tombstoned<T extends object>(record: T, by: string, reason: string, at: Date): T {
  return { ...record, deletedAt: at, deletedBy: by, deletedReason: reason, updatedAt: at };
}
