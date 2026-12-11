"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

import { Button } from "@galaxy-farm/ui";

import { useSyncEngine, useSyncStatus } from "@/app/_components/sync-provider";
import { LOCAL_STORES } from "@/lib/local/store";

/**
 * Until this device has pulled the farm once, the owner's screens say so.
 *
 * A new phone holds nothing, so every empty state and every count on it is a
 * lie until the first pull lands. This stands in for the whole page then, and
 * the page's own empty states only come back once `caughtUp` is true.
 *
 * Settings is let through: it holds Sign out, and a person on the wrong
 * account or a device that cannot finish must still be able to leave.
 */

const subscribeNever = () => () => undefined;

export function FirstSyncGate({ children }: { readonly children: ReactNode }) {
  const { store, caughtUp } = useSyncEngine();
  const pathname = usePathname();
  // False on the server and on the first client render, so both draw the page
  // and a returning device never flashes the gate over a list it already holds.
  const mounted = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );

  const settings = pathname === "/admin/settings" || pathname.startsWith("/admin/settings/");
  if (mounted && store !== undefined && !caughtUp && !settings) return <GettingReady />;
  return <>{children}</>;
}

/** How many records are on the device now. Only the record tables count. */
function useRecordCount(): number {
  const { store } = useSyncEngine();
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (store === undefined) return;
    let stopped = false;
    const read = async () => {
      try {
        const counts = await Promise.all(LOCAL_STORES.map((name) => store.db.table(name).count()));
        if (!stopped) setCount(counts.reduce((sum, n) => sum + n, 0));
      } catch {
        // A read that fails keeps the last count; the next tick tries again.
      }
    };
    void read();
    const timer = setInterval(() => void read(), 1000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [store]);

  return count;
}

function GettingReady() {
  const { syncNow } = useSyncEngine();
  const { offline, problem, syncing } = useSyncStatus();
  const count = useRecordCount();

  return (
    <div role="status" className="mx-auto flex w-full max-w-2xl flex-col gap-3 px-4 py-8 text-left">
      <h1 className="text-density font-semibold text-ink">Getting this device ready</h1>

      {offline ? (
        <>
          <p className="max-w-prose text-sm text-muted">
            {count === 0
              ? "No signal. This device has nothing on it yet. It fills up when the signal is back."
              : "No signal. Only part of the farm is on this device. The rest comes when the signal is back."}
          </p>
          <div>
            <Button busy={syncing} onClick={() => void syncNow()}>
              Try again
            </Button>
          </div>
        </>
      ) : problem !== undefined ? (
        <>
          <p className="max-w-prose text-sm text-muted">{problem}</p>
          <div>
            <Button busy={syncing} onClick={() => void syncNow()}>
              Try again
            </Button>
          </div>
        </>
      ) : (
        <>
          {/* Outside the live region's announcements: a number that moves each second is not news. */}
          <p aria-live="off" className="text-sm tabular-nums text-muted">
            {count.toLocaleString("en-US")} records so far.
          </p>
          <div
            aria-hidden="true"
            className="relative h-1 w-full max-w-xs overflow-hidden rounded-full bg-rule"
          >
            <span className="absolute inset-y-0 left-0 w-1/3 rounded-full bg-action gf-ready-sweep" />
          </div>
        </>
      )}
    </div>
  );
}
