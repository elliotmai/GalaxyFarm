"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

import type { Animal, BaseRecord, ListQuery, Ulid } from "@galaxy-farm/core";
import type { CattleProfile } from "@galaxy-farm/module-cattle";

import { useSyncEngine } from "@/app/_components/sync-provider";
import { withEffectiveHorns } from "@/lib/cattle-horns";
import {
  NO_RECORD,
  NO_RECORDS,
  queryKey,
  recordKey,
  recordSnapshotFor,
  snapshotFor,
  subscribeRecord,
  subscribeRecords,
  type RecordState,
  type RecordsState,
} from "@/lib/local/live-records";
import type { LocalStoreName } from "@/lib/local/store";

/**
 * Reading from the device (spec §4.2).
 *
 * These subscribe rather than fetch. Dexie's `liveQuery` re-runs the read
 * whenever the table changes, whichever way the change arrived — a local edit
 * or a sync pull writing a batch — which is the property the Pen Board depends
 * on: someone moves an animal from the house, and the kiosk in the barn
 * redraws without anybody touching it.
 *
 * `useSyncExternalStore` rather than `useState` in an effect, because the two
 * differ exactly where it is felt. An effect cannot run until after the first
 * paint, so a screen whose rows were already in hand still had to render once
 * as a skeleton and once again with its data. This reads the shared cache
 * during the render that mounts it, so a screen you have opened before draws
 * its rows immediately — see `live-records.ts` for what is shared and for how
 * long.
 */

export type { RecordState, RecordsState };

/**
 * Every store, as it is stored.
 *
 * Animals are the one exception: their horns come from the cattle profile (see
 * `withEffectiveHorns`), so the animal list is joined with the profiles here.
 * The profile read is only subscribed for the animals store, so every other
 * store still opens exactly one live query.
 */
export function useRecords<T extends BaseRecord>(
  store: LocalStoreName,
  query: Omit<ListQuery, "propertyId"> & { readonly propertyId: Ulid },
): RecordsState<T> {
  const animals = store === "animals";
  const stored = useStoredRecords<T>(store, query);
  const profiles = useStoredRecords<CattleProfile>(
    "cattleProfiles",
    { propertyId: query.propertyId },
    animals,
  );
  return useMemo(() => {
    if (!animals || profiles.loading) return stored;
    // The `animals` store only, so its records are animals.
    const joined = withEffectiveHorns(
      stored.records as unknown as readonly Animal[],
      profiles.records as readonly CattleProfile[],
    );
    return { records: joined as unknown as readonly T[], loading: stored.loading };
  }, [animals, stored, profiles]);
}

/**
 * One live read of a store. `live` false keeps the hook's shape but opens no
 * subscription, so a read that is not needed costs nothing.
 */
function useStoredRecords<T extends BaseRecord>(
  store: LocalStoreName,
  query: Omit<ListQuery, "propertyId"> & { readonly propertyId: Ulid },
  live = true,
): RecordsState<T> {
  const { store: local } = useSyncEngine();
  // The key *is* the query, canonically spelled, so everything below depends on
  // one string rather than on an object literal that is new on every render.
  const key = queryKey(store, query);

  const subscribe = useCallback(
    (onChange: () => void) => {
      if (local === undefined || !live) return () => {};
      return subscribeRecords(local, key, onChange);
    },
    [local, key, live],
  );

  const snapshot = useCallback(() => (live ? snapshotFor(key) : loading()), [key, live]);

  // The server has no IndexedDB, so it renders what a device with nothing
  // cached renders: loading. React uses this for the hydrating pass too, which
  // is what keeps a warm cache from tripping a hydration mismatch.
  return useSyncExternalStore(subscribe, snapshot, loading) as RecordsState<T>;
}

export function useRecord<T extends BaseRecord>(
  store: LocalStoreName,
  id: Ulid | undefined,
): RecordState<T> {
  const { store: local } = useSyncEngine();
  const key = id === undefined ? undefined : recordKey(store, id);

  const subscribe = useCallback(
    (onChange: () => void) => {
      if (local === undefined || id === undefined || key === undefined) return () => {};
      return subscribeRecord(local, store, id, key, onChange);
    },
    [local, store, id, key],
  );

  const snapshot = useCallback(
    () => (key === undefined ? oneLoading() : recordSnapshotFor(key)),
    [key],
  );

  return useSyncExternalStore(subscribe, snapshot, oneLoading) as RecordState<T>;
}

/**
 * The same two singletons the cache hands out, not fresh objects.
 *
 * `useSyncExternalStore` re-renders whenever the snapshot is not the reference
 * it saw last, and it asks for one more than once per render — a literal
 * returned from here would loop, and a second copy of the empty state would
 * make every hydration a re-render for nothing.
 */
function loading(): RecordsState<BaseRecord> {
  return NO_RECORDS;
}

function oneLoading(): RecordState<BaseRecord> {
  return NO_RECORD;
}

/**
 * Whether every one of these stores has answered its first read.
 *
 * For a screen built from many live reads, so it can draw once with all of
 * them rather than once per read. Each `useRecords` resolves on its own, and a
 * screen that renders as they arrive shows "Nothing on today's list" before
 * the chores have been read, then the chores, then the calving watch, then the
 * breeding group: four layouts in a second, which reads as the app loading
 * without its data and then jumping about. Holding the screen until this says
 * `true` and *then* mounting it means every read below finds its rows already
 * in `live-records`' shared cache, so the first paint is the finished one.
 *
 * The reads it opens are the same entries the screen's own `useRecords` calls
 * use (same store, same `{ propertyId }` query, so the same key), which is
 * why waiting here costs nothing extra: the screen's hooks join them.
 */
export function useStoresReady(stores: readonly LocalStoreName[], propertyId: Ulid): boolean {
  const { store: local } = useSyncEngine();
  // One string, so the callbacks depend on the list's contents rather than on
  // an array literal that is new every render.
  const joined = stores.join(",");

  const subscribe = useCallback(
    (onChange: () => void) => {
      if (local === undefined) return () => {};
      const stops = joined
        .split(",")
        .map((name) =>
          subscribeRecords(local, queryKey(name as LocalStoreName, { propertyId }), onChange),
        );
      return () => {
        for (const stop of stops) stop();
      };
    },
    [local, joined, propertyId],
  );

  const ready = useCallback(
    () =>
      joined
        .split(",")
        .every((name) => !snapshotFor(queryKey(name as LocalStoreName, { propertyId })).loading),
    [joined, propertyId],
  );

  return useSyncExternalStore(subscribe, ready, notReady);
}

function notReady(): boolean {
  return false;
}
