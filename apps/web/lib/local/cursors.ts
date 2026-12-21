import { PURGES_ENTITY, type Cursor, type CursorSet } from "@galaxy-farm/core";

import { snapshotKeysIn } from "@/lib/open-snapshot";

/**
 * Pull cursors, kept across restarts.
 *
 * Without this a device re-pulls the entire farm every time the tab is closed
 * and reopened. That is correct and wasteful on a laptop; on a phone with one
 * bar in a barn it is the difference between a sync that finishes and one that
 * does not.
 *
 * `localStorage` rather than IndexedDB: it is a handful of timestamps, and the
 * synchronous read means the engine can be handed its cursors before the first
 * pull rather than after it.
 */

const KEY = "galaxy-farm:cursors";

/**
 * Bumped when a device's copy has to be re-read from the server.
 *
 * Cursors are what stop a device pulling the whole farm every time it opens,
 * and that is exactly what makes a *fixed* pull unable to fix anything: a
 * record already on the device is never sent again, because nothing about it
 * changed. When the bug was in how records were read off the wire, every
 * device is holding the wrong shape and no amount of syncing corrects it.
 *
 * So a revision that does not match drops the cursors, which costs one full
 * pull — the same cost as clearing site data, which this file already calls
 * recoverable — and the records come back through the current reviving code.
 *
 * 2: timestamps inside JSON blobs (a hair card's `testedOn`, a breeding's
 * `pregCheck.date`) were left as strings by `reviveRecord`, and a screen that
 * formatted one crashed the app.
 *
 * 3: cursors outlived the records they describe. A phone whose IndexedDB had
 * been emptied kept its cursors in `localStorage`, and from then on was sent
 * only what changed after them — it showed today's edits and nothing older.
 * `verifyCursors` below stops that happening again; this revision repairs the
 * devices it already happened to.
 */
const REVISION_KEY = "galaxy-farm:cursors:revision";
export const CURSOR_REVISION = "3";

export function loadCursors(storage: Storage | undefined = globalThis.localStorage): CursorSet {
  // Stamped here rather than on save, so a device that never manages a full
  // sync still only re-pulls once per revision.
  const revision = storage?.getItem(REVISION_KEY);
  if (revision !== CURSOR_REVISION) {
    try {
      storage?.setItem(REVISION_KEY, CURSOR_REVISION);
      storage?.removeItem(KEY);
    } catch {
      // Out of quota. One extra full pull next time is the whole cost.
    }
    return {};
  }

  const raw = storage?.getItem(KEY);
  if (raw === null || raw === undefined || raw === "") return {};

  try {
    const parsed = JSON.parse(raw) as Record<string, { updatedAt: string; lastId: string }>;
    const cursors: Record<string, CursorSet[string]> = {};

    for (const [entity, cursor] of Object.entries(parsed)) {
      const updatedAt = new Date(cursor.updatedAt);
      // A cursor that became an Invalid Date would compare false against
      // everything and quietly pull nothing, forever. Dropping it means one
      // full re-pull, which is recoverable.
      if (Number.isNaN(updatedAt.getTime())) continue;
      cursors[entity] = { entity, updatedAt, lastId: cursor.lastId };
    }

    return cursors;
  } catch {
    // Corrupt storage costs one full pull, not a broken app.
    return {};
  }
}

export function saveCursors(
  cursors: CursorSet,
  storage: Storage | undefined = globalThis.localStorage,
): void {
  const value = JSON.stringify(cursors);
  try {
    storage?.setItem(KEY, value);
    return;
  } catch {
    // Most likely a full quota. The screen copies saved for opening instantly
    // are what fills it, and they are cheap to lose: a device that cannot keep
    // its cursors pulls the whole farm on every open, which is far worse.
  }
  try {
    if (storage === undefined) return;
    for (const key of snapshotKeysIn(storage)) storage.removeItem(key);
    storage.setItem(KEY, value);
  } catch {
    // Still refused (blocked site data): the cost is re-pulling next time.
  }
}

const CAUGHT_UP_KEY = "galaxy-farm:caught-up";
const LAST_SYNCED_KEY = "galaxy-farm:last-synced";

/**
 * When this device last finished a sync, kept across a restart so a screen
 * opened with no signal can say how old its records are (X-R12, PETS-R24).
 */
export function loadLastSynced(
  storage: Storage | undefined = globalThis.localStorage,
): Date | undefined {
  try {
    const at = Number(storage?.getItem(LAST_SYNCED_KEY) ?? Number.NaN);
    return Number.isFinite(at) && at > 0 ? new Date(at) : undefined;
  } catch {
    return undefined;
  }
}

export function saveLastSynced(
  at: Date,
  storage: Storage | undefined = globalThis.localStorage,
): void {
  try {
    storage?.setItem(LAST_SYNCED_KEY, String(at.getTime()));
  } catch {
    // The cost is no "as of" time after a restart with no signal.
  }
}

/**
 * Whether this device has ever finished a pull.
 *
 * Until it has, an empty list means "not here yet", not "none": a barn screen
 * paired a minute ago said "Nothing on today's list" with ten chores on the
 * farm (audit E3, A14).
 */
export function loadCaughtUp(storage: Storage | undefined = globalThis.localStorage): boolean {
  try {
    const flag = storage?.getItem(CAUGHT_UP_KEY);
    if (flag === "1") return true;
    if (flag === "0") return false;
    // No answer either way: a device from before the flag was kept. One that
    // has pulled (it holds cursors) has the farm on it, and must not be told
    // it is empty the first time it opens with no signal (audit A14).
    return Object.keys(loadCursors(storage)).length > 0;
  } catch {
    return false;
  }
}

export function saveCaughtUp(
  caughtUp: boolean,
  storage: Storage | undefined = globalThis.localStorage,
): void {
  try {
    // "0" is an answer too: a first pull cut short is not a device from before the flag.
    storage?.setItem(CAUGHT_UP_KEY, caughtUp ? "1" : "0");
  } catch {
    // The cost is one more "Getting the list" on the next visit.
  }
}

/** The part of the local database `verifyCursors` reads. */
export interface CursorCheckStore {
  /** Whether a record with this id is in this entity's table. */
  has(entity: string, id: string): Promise<boolean>;
  /**
   * Whether the entity's table holds any record at all. Optional: asked only
   * when the cursor's own record is gone, to tell "that one record was deleted
   * for good" (a purge) from "the browser emptied the table".
   */
  any?(entity: string): Promise<boolean>;
}

/**
 * One cursor's verdict: keep it, or pull that entity again from the start.
 *
 * Two cases used to throw a good cursor away, and each cost a full re-pull on
 * every open:
 * - The purge notes (`PURGES_ENTITY`) are applied, never stored, so there is no
 *   table to find a last record in. Their cursor was always "missing".
 * - A cursor's last record can be deleted for good by a purge note. The table
 *   is still full of everything older, so only an emptied table says the
 *   browser lost the records.
 */
async function cursorHolds(
  store: CursorCheckStore,
  entity: string,
  cursor: Cursor,
): Promise<boolean> {
  if (entity === PURGES_ENTITY) return true;
  if (await store.has(entity, cursor.lastId)) return true;
  return store.any !== undefined && (await store.any(entity));
}

/**
 * Only the cursors whose records are actually on this device.
 *
 * A cursor means "everything up to here is already in the local store", but it
 * lives in `localStorage` and the records live in IndexedDB, and a browser can
 * empty one without the other. Older Android in particular evicts IndexedDB
 * when storage runs low and leaves `localStorage` alone. The cursors then tell
 * the server the device is up to date, the server sends only newer changes, and
 * the older records are never sent again.
 *
 * So every cursor is checked against its own last record (`lastId`), which the
 * pull that set it wrote into that table. If the record is missing, the table
 * is not what the cursor says it is, and that entity is pulled again from the
 * start. That costs one lookup per entity, once per tab.
 *
 * A store that cannot be read gives no cursors at all: a full pull is always
 * safe, and trusting cursors without being able to check them is the bug.
 */
export async function verifyCursors(
  cursors: CursorSet,
  store: CursorCheckStore,
): Promise<CursorSet> {
  const kept: Record<string, Cursor> = {};
  try {
    await Promise.all(
      Object.entries(cursors).map(async ([entity, cursor]) => {
        if (cursor !== undefined && (await cursorHolds(store, entity, cursor))) {
          kept[entity] = cursor;
        }
      }),
    );
  } catch {
    return {};
  }
  return kept;
}

/**
 * `verifyCursors`, but a read that fails is tried again before it counts.
 *
 * iOS opens a page's IndexedDB slowly after the app has been put away, and the
 * first read can fail with a connection error that the second one does not.
 * Taking that first failure as "this device holds nothing" threw every cursor
 * away, and the open pulled the whole farm again: tens of requests and the
 * full herd history on every open from the home screen.
 *
 * `read` must throw when the store cannot be read, and say `false` only when it
 * could and the record was not there. After the last attempt the stored cursors
 * are kept as they were: a store that stays unreadable cannot take a pull's
 * records either, so nothing moves the cursors past what it holds.
 */
export async function verifyCursorsWithRetry(
  cursors: CursorSet,
  read: CursorCheckStore,
  options: {
    readonly delaysMs?: readonly number[];
    readonly wait?: (ms: number) => Promise<void>;
  } = {},
): Promise<CursorSet> {
  const delays = options.delaysMs ?? [400, 1500, 4000];
  const wait = options.wait ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const kept: Record<string, Cursor> = {};
  let unreadable = false;

  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    unreadable = false;
    for (const key of Object.keys(kept)) delete kept[key];
    await Promise.all(
      Object.entries(cursors).map(async ([entity, cursor]) => {
        if (cursor === undefined) return;
        try {
          if (await cursorHolds(read, entity, cursor)) kept[entity] = cursor;
        } catch {
          unreadable = true;
        }
      }),
    );
    if (!unreadable) return kept;
    const delay = delays[attempt];
    if (delay !== undefined) await wait(delay);
  }
  return cursors;
}
