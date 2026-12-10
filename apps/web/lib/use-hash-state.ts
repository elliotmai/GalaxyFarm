import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { adoptLegacyBare, adoptLegacyQuery, type LegacyQueryKey } from "@galaxy-farm/ui";

/**
 * The in-page view hook, for screens that are not a `Tabs` strip (spec: "In-page
 * views live in the URL hash"). The logic lives in `@galaxy-farm/ui` so the
 * `Tabs` primitive can use it too; this is the app's name for it.
 */
export {
  parseHashList,
  readHashValue,
  setHashValue,
  SEARCH_HASH_LIMIT,
  useHashFlag,
  useHashList,
  useHashSearch,
  useHashTab,
  useHashValue,
  writeHashValue,
} from "@galaxy-farm/ui";

/**
 * Old `?` links, carried into the hash once on arrival (decision 79; see
 * `adoptLegacyQuery`). The address is also handed to Next's router: the router
 * keeps its own copy of the URL and writes it back after a route change, which
 * would otherwise restore the query string and drop the hash.
 */
export function useLegacyQuery(legacy: readonly LegacyQueryKey[]): void {
  const router = useRouter();
  useEffect(() => {
    const next = adoptLegacyQuery(legacy);
    if (next !== undefined) router.replace(next, { scroll: false });
    // Once per arrival: the caller's list is a literal, and a later write must
    // not re-read a query string that no longer has it.
  }, []);
}

/**
 * Earlier bare hash parts (`#plan`) carried into the screen's keyed part
 * (`view=plan`) once on arrival; see `adoptLegacyBare`. Same router hand-off as
 * `useLegacyQuery`, for the same reason.
 */
export function useLegacyBare(key: string, ids: readonly string[], fallback: string): void {
  const router = useRouter();
  useEffect(() => {
    const next = adoptLegacyBare(key, ids, fallback);
    if (next !== undefined) router.replace(next, { scroll: false });
    // Once per arrival, like `useLegacyQuery`.
  }, []);
}
