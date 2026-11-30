"use client";

import { useSyncExternalStore } from "react";

import { cachedZntHerd, subscribeZntHerd, type ZntHerd } from "@/lib/znt-herd";

/**
 * ZNT's breeding herd for this property, as the browser last heard it, and a
 * re-render when a newer copy arrives (`ZntHerdLoader`, the link card). Pass
 * it to `feedingChoresFor` and list it among the memo's dependencies.
 */
export function useZntHerd(propertyId: string | undefined): ZntHerd | undefined {
  return useSyncExternalStore(
    subscribeZntHerd,
    () => cachedZntHerd(propertyId),
    () => undefined,
  );
}
