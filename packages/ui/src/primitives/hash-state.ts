"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * In-page views live in the URL hash (spec, "In-page views live in the URL hash").
 *
 * A customer's page opens on `/admin/customers/<id>#breeding`, and that link
 * refreshes, shares and goes Back to the same view. The hash is written with
 * `history.replaceState`, so tapping through tabs never fills the Back stack,
 * and read after mount, so the first client render equals the server render.
 *
 * Grammar. The hash body is `&`-separated parts:
 * - a bare part (`breeding`) is the view of the strip with no key;
 * - a `key=value` part (`history=used`) is the view of the strip whose
 *   `hashKey` is `key`.
 * Anything else in the hash (`token=...` for breeder and sign-in links) belongs
 * to somebody else and is never read, rewritten or removed.
 *
 * Values are stable tab ids, never names or tags (URLs use ids only). The
 * default view writes nothing, so the URL stays clean.
 */

/** Dispatched after we write, because `replaceState` fires no event itself. */
export const HASH_EVENT = "galaxy-farm:hash";

function hashParts(hash: string): string[] {
  const body = hash.startsWith("#") ? hash.slice(1) : hash;
  return body === "" ? [] : body.split("&").filter((part) => part !== "");
}

function splitPart(part: string): { readonly key: string | undefined; readonly value: string } {
  const equals = part.indexOf("=");
  if (equals === -1) return { key: undefined, value: part };
  return { key: part.slice(0, equals), value: part.slice(equals + 1) };
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** The raw value the hash holds for `key` (`undefined` key = the bare strip). */
export function readHashValue(hash: string, key: string | undefined): string | undefined {
  for (const part of hashParts(hash)) {
    const { key: partKey, value } = splitPart(part);
    if (partKey === key && value !== "") return decode(value);
  }
  return undefined;
}

/**
 * The hash after setting `key` to `value`. `undefined` clears this strip's
 * part. Bare parts are only dropped when they are one of `ownIds`, so a
 * foreign bare token survives.
 */
export function writeHashValue(
  hash: string,
  key: string | undefined,
  value: string | undefined,
  ownIds: readonly string[] = [],
): string {
  const kept = hashParts(hash).filter((part) => {
    const { key: partKey, value: partValue } = splitPart(part);
    if (partKey !== key) return true;
    if (key === undefined) return !ownIds.includes(decode(partValue));
    return false;
  });
  if (value !== undefined) kept.push(key === undefined ? value : `${key}=${value}`);
  return kept.join("&");
}

/**
 * Writes one strip's view into the address bar, keeping the path, the query
 * string and `history.state` (Next keeps its router state there). Does nothing
 * when the hash would not change.
 */
export function setHashValue(
  key: string | undefined,
  value: string | undefined,
  ownIds: readonly string[] = [],
): void {
  if (typeof window === "undefined") return;
  const { pathname, search, hash } = window.location;
  const body = writeHashValue(hash, key, value, ownIds);
  const next = `${pathname}${search}${body === "" ? "" : `#${body}`}`;
  const current = `${pathname}${search}${hash}`;
  if (next === current) return;
  window.history.replaceState(window.history.state, "", next);
  window.dispatchEvent(new Event(HASH_EVENT));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  window.addEventListener("popstate", onChange);
  window.addEventListener(HASH_EVENT, onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(HASH_EVENT, onChange);
  };
}

const serverHash = (): string => "";
const clientHash = (): string => window.location.hash;

/**
 * The live hash. `""` on the server and during hydration, the real hash once
 * React has mounted, so no screen renders a view its server markup did not.
 */
export function useHashSnapshot(): string {
  return useSyncExternalStore(subscribe, clientHash, serverHash);
}

/** The raw value for `key`, or `undefined` before mount. */
export function useHashValue(key: string | undefined): string | undefined {
  return readHashValue(useHashSnapshot(), key);
}

/**
 * A view chosen from a fixed set, derived from the hash. Anything that is not
 * one of `ids` (an unknown id, or a stale tab that no longer renders) falls
 * back to `fallback`. Selecting `fallback` clears the hash.
 */
export function useHashTab<T extends string>(
  key: string | undefined,
  ids: readonly T[],
  fallback: T,
): readonly [T, (id: T) => void] {
  const raw = useHashValue(key);
  const active: T =
    raw !== undefined && (ids as readonly string[]).includes(raw) ? (raw as T) : fallback;
  const select = useCallback(
    (id: T) => setHashValue(key, id === fallback ? undefined : id, ids),
    // `ids` is rebuilt each render; only its words matter to the write.
    [key, fallback, ids.join("\u0000")],
  );
  return [active, select] as const;
}
