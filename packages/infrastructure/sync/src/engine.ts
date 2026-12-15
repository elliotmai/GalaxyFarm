import {
  advance,
  applyPatch,
  backoffDelayMs,
  cursorFor,
  drainableNow,
  isServerError,
  isStuck,
  PURGES_ENTITY,
  type FieldValue,
  type PurgeNote,
} from "@galaxy-farm/core";
import type {
  AuditEntry,
  BaseRecord,
  Clock,
  CursorSet,
  IdGenerator,
  Patch,
  PullPage,
  PushResult,
  Repository,
  SyncTransport,
} from "@galaxy-farm/core";

import { type OutboxEntry, type OutboxOperation, type OutboxStore } from "./outbox.js";

/**
 * The engine that drives push and pull (spec §4.2).
 *
 * It deliberately owns no transport of its own. The server is reached through
 * a port, so the whole reconciliation loop can be tested against a fake that
 * fails, delays, and reorders — which is the only way to have any confidence in
 * behavior that only ever misbehaves on a bad connection in a metal barn.
 */

/**
 * A ceiling on pull rounds per sync. Reached only by a device that has been
 * offline for a very long time, which then catches up on the next sync rather
 * than holding this one open indefinitely.
 */
const MAX_PULL_ROUNDS = 20;

/** The fewest entries a push sends once it has backed off. */
const MIN_BATCH = 5;
/** A push that took longer than this sends half as many next time (audit J9). */
const SLOW_PUSH_MS = 10_000;

export interface SyncEngineOptions<T extends BaseRecord> {
  readonly outbox: OutboxStore;
  readonly transport: SyncTransport<T>;
  /** Local stores to apply pulled records into, keyed by entity name. */
  readonly repositories: ReadonlyMap<string, Repository<T>>;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly deviceId: string;
  /** How many outbox entries to send per push. */
  readonly batchSize?: number;
  /**
   * Called with the cursors after every pull round that wrote records.
   *
   * A first pull is many rounds, and the records of each are already on the
   * device when it ends. A caller that kept the cursors only once the whole
   * run finished lost them whenever the app was put away part way, and the
   * next open pulled the farm from the start again.
   */
  readonly onCursors?: (cursors: CursorSet) => void;
}

export interface SyncOutcome {
  readonly pushed: number;
  readonly rejected: number;
  readonly pulled: number;
  readonly audit: readonly AuditEntry[];
  /** Set when the engine could not reach the server at all. */
  readonly offline: boolean;
  /**
   * Set when the *server* refused, as opposed to not being reachable.
   *
   * The two need telling apart on screen: no signal in a pasture is normal and
   * self-correcting, a 500 is a fault somebody has to fix. Reported as the
   * message the server gave, because "sync failed" is not actionable.
   */
  readonly problem?: string | undefined;
  /** Set when the pull stopped with the server still holding more for this device. */
  readonly more?: true;
}

export class SyncEngine<T extends BaseRecord> {
  private cursors: CursorSet = {};
  private lastAttemptAt: Date | undefined;

  /**
   * Consecutive failures to reach the server at all.
   *
   * Backoff belongs to the connection, not to the entries waiting on it. A
   * server that is down is not a verdict on what somebody typed, so the delay
   * is tracked here and every queued entry keeps its attempt count of zero.
   */
  private transportFailures = 0;
  private lastFailureAt: Date | undefined;

  /**
   * How many entries the next push sends (audit J9). A long backlog in one
   * request can outlast the host's time limit: the server applies it, the
   * device never hears, and sends the same batch again. So a slow or failed
   * push halves the next one, down to MIN_BATCH, and a quick one doubles it
   * back up to the configured size.
   */
  private batch: number;

  constructor(private readonly options: SyncEngineOptions<T>) {
    this.batch = options.batchSize ?? 50;
  }

  /** The size the next push will send, for tests and the sync status. */
  nextBatchSize(): number {
    return this.batch;
  }

  private resize(slowOrFailed: boolean): void {
    const most = this.options.batchSize ?? 50;
    this.batch = slowOrFailed
      ? Math.max(Math.min(MIN_BATCH, most), Math.floor(this.batch / 2))
      : Math.min(most, this.batch * 2);
  }

  /**
   * Record a local mutation.
   *
   * Called after the local store has been written, never instead of it — the
   * UI must already be showing the new value before this runs.
   */
  async enqueue(operation: OutboxOperation, patch: Patch): Promise<OutboxEntry> {
    const entry: OutboxEntry = {
      id: this.options.ids.next(),
      operation,
      patch,
      queuedAt: this.options.clock.now(),
      deviceId: this.options.deviceId,
      attempts: 0,
    };
    await this.options.outbox.append(entry);
    return entry;
  }

  async pendingCount(): Promise<number> {
    return this.options.outbox.size();
  }

  /** Entries the server has rejected often enough to be set aside (§4.2). */
  async stuckCount(): Promise<number> {
    return (await this.options.outbox.stuck()).length;
  }

  /**
   * Put every retired entry back in the queue.
   *
   * Offered rather than automatic. An entry the server keeps refusing usually
   * needs a person to look at what it is trying to write; retrying it on a
   * timer forever would just hide that.
   */
  async retryStuck(): Promise<number> {
    const stuck = await this.options.outbox.stuck();
    await this.options.outbox.revive(stuck.map((entry) => entry.id));
    // Cleared so the revived entries are eligible immediately rather than
    // waiting out a backoff earned before they were set aside.
    this.lastAttemptAt = undefined;
    this.transportFailures = 0;
    this.lastFailureAt = undefined;
    return stuck.length;
  }

  cursorState(): CursorSet {
    return this.cursors;
  }

  /** Restore cursors after a restart, so a pull does not start from scratch. */
  restoreCursors(cursors: CursorSet): void {
    this.cursors = cursors;
  }

  async push(): Promise<Omit<SyncOutcome, "pulled">> {
    const now = this.options.clock.now();

    // Still cooling off from a server that could not be reached. Returning
    // early rather than hammering a dead endpoint every time the tab regains
    // focus; the entries themselves are untouched and stay eligible.
    if (
      this.lastFailureAt !== undefined &&
      now.getTime() - this.lastFailureAt.getTime() < backoffDelayMs(this.transportFailures)
    ) {
      return { pushed: 0, rejected: 0, audit: [], offline: this.transportFailures > 0 };
    }

    // The whole queue, then filter, then take a batch — in that order.
    //
    // Taking the oldest N and *then* filtering is head-of-line blocking: a
    // handful of retired entries at the front of the queue makes every fresh
    // edit behind them invisible to this method, and the count on screen goes
    // up forever while nothing is ever sent. That is exactly what happened.
    const queued = await this.options.outbox.pending();
    const ready = drainableNow(queued, now, this.lastAttemptAt).slice(0, this.batch);

    if (ready.length === 0) {
      return { pushed: 0, rejected: 0, audit: [], offline: false };
    }

    this.lastAttemptAt = now;

    let result: PushResult;
    try {
      result = await this.options.transport.push(ready);
    } catch (error) {
      // Server unreachable *or* refusing: either way keep every entry and let
      // backoff space out the retries. Nothing is lost, which is the entire
      // point of the outbox — but a refusal is reported so it can be shown as
      // a fault rather than as ordinary offline.
      const reason = error instanceof Error ? error.message : String(error);
      // `defer`, not `fail`. Nothing here was rejected — the batch never
      // arrived — and counting an outage against each entry is what retires a
      // whole outbox eight minutes into a server being down.
      for (const entry of ready) await this.options.outbox.defer(entry.id, reason);

      this.resize(true);
      this.transportFailures += 1;
      this.lastFailureAt = now;

      return isServerError(error)
        ? { pushed: 0, rejected: 0, audit: [], offline: false, problem: reason }
        : { pushed: 0, rejected: 0, audit: [], offline: true };
    }

    // Reached the server: the connection backoff resets whatever the server
    // then had to say about individual entries.
    this.resize(this.options.clock.now().getTime() - now.getTime() > SLOW_PUSH_MS);
    this.transportFailures = 0;
    this.lastFailureAt = undefined;

    await this.options.outbox.ack(result.accepted);
    for (const rejection of result.rejected) {
      await this.options.outbox.fail(rejection.id, rejection.reason);
    }

    return {
      pushed: result.accepted.length,
      rejected: result.rejected.length,
      audit: result.audit,
      offline: false,
    };
  }

  /**
   * Pull until the server has nothing more.
   *
   * The server pages, and a device that stopped after one full page would sit
   * permanently one page behind — worst on the device that has been off
   * longest, which is exactly the one that needs to catch up. Each round
   * advances the cursors, so a round that returns nothing new terminates it.
   */
  async pull(): Promise<{
    readonly pulled: number;
    readonly offline: boolean;
    readonly problem?: string | undefined;
    /** Set when the rounds ran out with the server still holding more for this device. */
    readonly more?: true;
  }> {
    if (this.options.repositories.size === 0) return { pulled: 0, offline: false };
    // The purge notes ride along with the stores: each names a record deleted
    // for good on another device, to drop here too.
    const entities = [...this.options.repositories.keys(), PURGES_ENTITY];

    let pulled = 0;
    let more = false;
    // After the first round only the tables with more to come are asked
    // again. Asking for all of them every round made a new device wait on
    // every finished table for each page of the one long one.
    let asking = entities;

    for (let round = 0; round < MAX_PULL_ROUNDS; round += 1) {
      let pages: readonly PullPage<T>[];
      try {
        pages = await this.options.transport.pull(this.cursors, asking);
      } catch (error) {
        // Whatever earlier rounds wrote is kept — the cursors moved with it,
        // so the next sync resumes rather than starting over.
        return isServerError(error)
          ? { pulled, offline: false, problem: error.message }
          : { pulled, offline: true };
      }

      // Read after the pull returns, not before it: the edit this protects is
      // the one made while the request was in flight.
      const queued = (await this.options.outbox.pending()).filter((entry) => !isStuck(entry));

      let written = 0;
      const unfinished: string[] = [];
      for (const page of pages) {
        if (page.entity === PURGES_ENTITY) {
          for (const note of page.records as unknown as readonly PurgeNote[]) {
            await this.options.repositories.get(note.entity)?.purge(note.recordId);
          }
          if (page.records.length > 0) {
            this.cursors = advance(this.cursors, page.entity, page.records);
            written += page.records.length;
          }
          if (page.hasMore) unfinished.push(page.entity);
          continue;
        }
        const repository = this.options.repositories.get(page.entity);
        if (repository === undefined || page.records.length === 0) continue;

        // Tombstones are saved like any other record. Writing them rather than
        // deleting locally is what stops a record resurrecting on the next pull
        // from a device that missed the deletion.
        await repository.saveMany(rebased(page.entity, page.records, queued));
        this.cursors = advance(this.cursors, page.entity, page.records);
        written += page.records.length;
        if (page.hasMore) unfinished.push(page.entity);
      }

      pulled += written;
      if (written > 0) this.options.onCursors?.(this.cursors);

      // Stop when the server says there is no more. A table that claims more
      // but sent nothing is not asked again, which is what stops a server
      // that always claims more from spinning this loop forever.
      asking = unfinished;
      more = asking.length > 0;
      if (!more) break;
    }

    return { pulled, offline: false, ...(more ? { more: true as const } : {}) };
  }

  /**
   * Push before pull.
   *
   * Sending local work first means the server has already seen it when the
   * pull response is built, so a device does not immediately receive a stale
   * version of the row it just changed.
   */
  async sync(): Promise<SyncOutcome> {
    const pushed = await this.push();
    const pulled = await this.pull();

    const problem = pushed.problem ?? pulled.problem;

    return {
      ...pushed,
      pulled: pulled.pulled,
      offline: pushed.offline || pulled.offline,
      ...(problem === undefined ? {} : { problem }),
      ...(pulled.more === true ? { more: true as const } : {}),
    };
  }

  /** Cursor for one entity, for diagnostics and for persisting across restarts. */
  cursorForEntity(entity: string) {
    return cursorFor(this.cursors, entity);
  }
}

/**
 * What arrived, with this device's unsent work laid back over it.
 *
 * A pull answers with the server's copy as of the request. Anything edited
 * here after the push that preceded it is still in the outbox — and saving
 * the server's copy straight over the local one put the old value back on
 * screen: a capacity cleared a second after an earlier save came back the
 * moment that save's pull landed, and the next save from a form opened on it
 * sent the old value up again. The outbox still holds the change, so
 * re-applying it is exact, and the server's word on every other field stands.
 * Stuck entries are left out: the server has refused them, and keeping their
 * values on screen would show something that is never going to be true.
 */
export function rebased<T extends BaseRecord>(
  entity: string,
  records: readonly T[],
  queued: readonly OutboxEntry[],
): T[] {
  const mine = queued.filter((entry) => entry.patch.entity === entity);
  if (mine.length === 0) return [...records];
  return records.map((record) =>
    mine
      .filter((entry) => entry.patch.recordId === record.id)
      .reduce(
        (current, entry) =>
          applyPatch(current as unknown as Record<string, FieldValue>, entry.patch) as unknown as T,
        record,
      ),
  );
}
