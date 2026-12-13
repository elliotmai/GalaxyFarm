import type { BaseRecord } from "../entities/record.js";
import type { OutboxEntry } from "../ports/sync.js";
import type { Ulid } from "../types/ids.js";
import type { AuditEntry } from "./merge.js";
import type { CursorSet } from "./cursors.js";

/**
 * What crosses the wire between a device and the server (spec §4.2).
 *
 * Stated once, in the kernel, because both ends implement it: the engine on
 * device expects these shapes back, and the push and pull handlers on the
 * server produce them. Declared twice, they would agree right up until the
 * afternoon somebody changed one of them.
 */

export interface PushRejection {
  readonly id: Ulid;
  readonly reason: string;
}

export interface PushResult {
  /** Entries the server durably accepted; safe to drop from the outbox. */
  readonly accepted: readonly Ulid[];
  /** Entries the server rejected, with the reason. */
  readonly rejected: readonly PushRejection[];
  /** Field-level resolutions the server performed while applying. */
  readonly audit: readonly AuditEntry[];
}

/**
 * The pull page that says which records were deleted for good.
 *
 * Not a store on the device: its records are `{ id, entity, recordId }` notes,
 * one per purge, paged and cursored like any entity so a device that was off
 * for a month still hears of every one. The engine purges each named record
 * from its own store. A tombstone cannot do this job, because a purged row is
 * gone from the server and would simply stop appearing.
 */
export const PURGES_ENTITY = "syncPurges";

/** One "deleted for good" note, as a pull page carries it. */
export interface PurgeNote extends BaseRecord {
  readonly entity: string;
  readonly recordId: Ulid;
}

export interface PullPage<T extends BaseRecord = BaseRecord> {
  readonly entity: string;
  /** Live records and tombstones alike — a deletion travels as a record. */
  readonly records: readonly T[];
  /**
   * True when the page hit its limit and more is waiting. A device that stops
   * pulling on a full page would sit one page behind forever.
   */
  readonly hasMore: boolean;
}

export interface SyncTransport<T extends BaseRecord> {
  push(entries: readonly OutboxEntry[]): Promise<PushResult>;
  pull(cursors: CursorSet, entities: readonly string[]): Promise<readonly PullPage<T>[]>;
}

/**
 * The server answered, and the answer was no.
 *
 * Distinct from an unreachable server on purpose. Both leave the outbox
 * intact, but they mean opposite things to the person holding the phone: no
 * signal in a pasture is normal and self-correcting, while a server returning
 * 500 is a fault that will still be there tomorrow. Rendering the second as
 * "Offline" — which is what happened — hides a broken deploy behind a state
 * everyone has learned to ignore.
 */
export class SyncServerError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Set when the server named the cause, e.g. schema drift. */
    readonly kind?: string,
  ) {
    super(message);
    this.name = "SyncServerError";
  }
}

/** Did the server answer, or was it simply not there? */
export function isServerError(error: unknown): error is SyncServerError {
  return error instanceof SyncServerError;
}
