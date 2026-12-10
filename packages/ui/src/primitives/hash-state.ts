"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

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
 * Filters and sorts use the same grammar, with their own keys: a status
 * chip is `status=open`, a sort is `sort=herdId&dir=desc`, a show-archived
 * switch is `archived=on`, and a search box is `q=<text>`. Values are stable
 * ids or enum values, never names or tags (URLs use ids only), and they are
 * encoded on write, so a search with `&` or `=` in it cannot split a part.
 * The default value writes nothing, so the URL stays clean; a value the
 * screen does not know falls back to the default.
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
  if (value !== undefined) {
    const encoded = encodeURIComponent(value);
    kept.push(key === undefined ? encoded : `${key}=${encoded}`);
  }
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
  // `null`, not `window.history.state`: Next patches replaceState to sync its router
  // copy of the URL, but only when the state is not its own. Passing its own state
  // back leaves the router holding the old hash, and its next update restores it.
  window.history.replaceState(null, "", next);
  window.dispatchEvent(new Event(HASH_EVENT));
}

/**
 * One old `?name=value` link, carried over to the hash. `query` is the name the
 * link used; `hashKey` is the strip it becomes (`undefined` = the bare strip).
 */
export type LegacyQueryKey = readonly [query: string, hashKey: string | undefined];

/**
 * Old `?` links, read once on arrival (decision 79). Each legacy name the query
 * string holds is copied into the hash, unless the hash already has that strip,
 * so the hash wins. The copied names are then taken off the query string, so a
 * reload cannot bring a value back over a later choice. Nothing else in the
 * query string is touched, and nothing writes a query string back.
 *
 * Returns the address it wrote, or `undefined` when there was nothing to carry
 * over. The app's wrapper also tells Next's router, which keeps its own copy of
 * the URL and would otherwise put the query string back.
 */
export function adoptLegacyQuery(legacy: readonly LegacyQueryKey[]): string | undefined {
  if (typeof window === "undefined") return undefined;
  const { pathname, search, hash } = window.location;
  const query = new URLSearchParams(search);
  let body = hash.startsWith("#") ? hash.slice(1) : hash;
  let moved = false;
  for (const [name, hashKey] of legacy) {
    const value = query.get(name);
    if (value === null) continue;
    // crud-guard: allow-unconfirmed — drops a query key from the address bar, nothing persisted
    query.delete(name);
    moved = true;
    if (value !== "" && readHashValue(body, hashKey) === undefined) {
      body = writeHashValue(body, hashKey, value);
    }
  }
  if (!moved) return undefined;
  const rest = query.toString();
  const next = `${pathname}${rest === "" ? "" : `?${rest}`}${body === "" ? "" : `#${body}`}`;
  // `null`, not `window.history.state`: Next patches replaceState to sync its router
  // copy of the URL, but only when the state is not its own. Passing its own state
  // back leaves the router holding the old hash, and its next update restores it.
  window.history.replaceState(null, "", next);
  window.dispatchEvent(new Event(HASH_EVENT));
  return next;
}

/**
 * Earlier builds wrote a strip's choice as a bare part (`#plan`, `#birds`) and
 * a later one as the keyed part (`view=plan`, `scope=birds`). Once a screen
 * owns its choice under a key, the bare form is adopted on arrival and then
 * taken out of the address, so one choice is one part. Only the screen's own
 * ids are adopted; any other bare token is somebody else's and stays.
 *
 * `fallback` is the default, which writes nothing. A keyed part that already
 * exists wins over the bare one, which is then only removed.
 *
 * Returns the address it wrote, or `undefined` when there was nothing to adopt.
 */
export function adoptLegacyBare(
  key: string,
  ids: readonly string[],
  fallback: string,
): string | undefined {
  if (typeof window === "undefined") return undefined;
  const { pathname, search, hash } = window.location;
  const body = hash.startsWith("#") ? hash.slice(1) : hash;
  const bare = hashParts(body)
    .map(splitPart)
    .filter((part) => part.key === undefined && ids.includes(decode(part.value)));
  if (bare.length === 0) return undefined;

  const first = decode(bare[0]?.value ?? "");
  const withoutBare = writeHashValue(body, undefined, undefined, ids);
  const next =
    readHashValue(body, key) === undefined
      ? writeHashValue(withoutBare, key, first === fallback ? undefined : first)
      : withoutBare;
  const address = `${pathname}${search}${next === "" ? "" : `#${next}`}`;
  if (address === `${pathname}${search}${hash}`) return undefined;
  // `null`, not `window.history.state`: see `setHashValue`.
  window.history.replaceState(null, "", address);
  window.dispatchEvent(new Event(HASH_EVENT));
  return address;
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

/**
 * The chosen members of a fixed list, from a comma-separated part
 * (`module=cattle,feed`). Unknown names are dropped, duplicates collapse, and
 * the order is the order of `ids`, so one selection has one spelling.
 */
export function parseHashList<T extends string>(
  raw: string | undefined,
  ids: readonly T[],
): readonly T[] {
  if (raw === undefined) return [];
  const wanted = new Set(raw.split(","));
  return ids.filter((id) => wanted.has(id));
}

/**
 * A multi-select held in the hash under `key`. The empty selection writes no
 * part, like every other default. The selection is a pure function of the
 * hash, so it survives a reload and Back exactly as a single choice does.
 */
export function useHashList<T extends string>(
  key: string,
  ids: readonly T[],
): readonly [readonly T[], (next: readonly T[]) => void] {
  const raw = useHashValue(key);
  const selected = useMemo(() => parseHashList(raw, ids), [raw, ids]);
  const set = useCallback(
    (next: readonly T[]) => {
      const chosen = ids.filter((id) => next.includes(id));
      setHashValue(key, chosen.length === 0 ? undefined : chosen.join(","));
    },
    [key, ids],
  );
  return [selected, set] as const;
}

/** The longest search text that is written to the hash; longer text is not. */
export const SEARCH_HASH_LIMIT = 40;

/** Debounce for search writes, so typing does not rewrite the URL per key. */
export const SEARCH_WRITE_DELAY_MS = 300;

/**
 * An on/off switch in the hash, such as "show the ones no longer here". On is
 * `key=on`; off is no part at all.
 */
export function useHashFlag(key: string): readonly [boolean, (on: boolean) => void] {
  const [active, select] = useHashTab(key, ["on"], "off");
  const set = useCallback((on: boolean) => select(on ? "on" : "off"), [select]);
  return [active === "on", set] as const;
}

/**
 * A search box whose text lives in the hash under `key` (conventionally `q`).
 *
 * The input is controlled by local state, so typing is never fought over. The
 * text narrows the list as it is typed; the hash is written only after a pause
 * (`SEARCH_WRITE_DELAY_MS`), with `replaceState`. Text longer than
 * `SEARCH_HASH_LIMIT` is kept on screen but not written, and the part is
 * removed rather than left holding a stale prefix. The text is seeded from the
 * hash after mount, and re-read only when the hash changes to something this
 * box did not write (Back, or a link opened in the same tab), so a write can
 * never overwrite text that is mid-typing.
 */
export function useHashSearch(
  key: string,
  limit: number = SEARCH_HASH_LIMIT,
): readonly [string, (text: string) => void] {
  const fromHash = useHashValue(key) ?? "";
  const [text, setText] = useState(fromHash);
  const lastWritten = useRef<string>("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (fromHash === lastWritten.current) return;
    lastWritten.current = fromHash;
    setText(fromHash);
  }, [fromHash]);

  useEffect(
    () => () => {
      if (timer.current !== undefined) clearTimeout(timer.current);
    },
    [],
  );

  const update = useCallback(
    (next: string) => {
      setText(next);
      if (timer.current !== undefined) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        const trimmed = next.trim();
        const value = trimmed.length > limit ? "" : trimmed;
        lastWritten.current = value;
        setHashValue(key, value === "" ? undefined : value);
      }, SEARCH_WRITE_DELAY_MS);
    },
    [key, limit],
  );

  return [text, update] as const;
}
