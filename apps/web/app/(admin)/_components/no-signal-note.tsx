"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";

import { loadedWords } from "@/app/_components/keep-last-good";
import { useSyncStatus } from "@/app/_components/sync-provider";
import { drawsOnServer } from "@/lib/shell-routes";

/**
 * On a page that draws from the server, says when its copy loaded while there
 * is no signal (audit J2). Renders nothing online, and nothing on a page that
 * draws from the device, which works the same with or without signal.
 */
export function NoSignalNote({
  renderedAt,
  className,
  asOf = false,
}: {
  readonly renderedAt: number;
  readonly className?: string | undefined;
  /**
   * On a page that reads the device, say how old the device's records are
   * (X-R12): "No signal. Records on this phone as of 6:10 AM." Off where
   * something else already says it, as the barn screen's masthead does.
   */
  readonly asOf?: boolean;
}) {
  const { offline, lastSyncedAt } = useSyncStatus();
  return (
    <NoSignalLine
      offline={offline}
      renderedAt={renderedAt}
      className={className}
      {...(asOf && lastSyncedAt !== undefined ? { syncedAt: lastSyncedAt.getTime() } : {})}
    />
  );
}

const subscribe = (changed: () => void) => {
  window.addEventListener("online", changed);
  window.addEventListener("offline", changed);
  return () => {
    window.removeEventListener("online", changed);
    window.removeEventListener("offline", changed);
  };
};

/**
 * The same line on a surface with no sync loop to ask (the breeder's pages,
 * which read everything from the server): the browser's own word on the signal.
 */
export function BrowserNoSignalNote({
  renderedAt,
  className,
}: {
  readonly renderedAt: number;
  readonly className?: string | undefined;
}) {
  const offline = useSyncExternalStore(
    subscribe,
    () => !navigator.onLine,
    () => false,
  );
  return <NoSignalLine offline={offline} renderedAt={renderedAt} className={className} />;
}

function NoSignalLine({
  offline,
  renderedAt,
  className = "text-sm text-muted",
  syncedAt,
}: {
  readonly offline: boolean;
  readonly renderedAt: number;
  readonly className?: string | undefined;
  /** When the device last synced, for a page that reads the device. */
  readonly syncedAt?: number | undefined;
}) {
  const pathname = usePathname();
  const [loadedAt, setLoadedAt] = useState(renderedAt);
  const seen = useRef(pathname);

  // Going somewhere new while online loads the page again, so its copy is new.
  useEffect(() => {
    if (seen.current === pathname) return;
    seen.current = pathname;
    if (!offline) setLoadedAt(Date.now());
  }, [pathname, offline]);

  if (!offline) return null;
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!drawsOnServer(pathname)) {
    if (syncedAt === undefined) return null;
    return (
      <p role="status" className={className}>
        No signal. Records on this device as of {loadedWords(syncedAt, Date.now(), timeZone)}.
        Changes are kept and sent later.
      </p>
    );
  }
  return (
    <p role="status" className={className}>
      No signal. Showing what loaded at {loadedWords(loadedAt, Date.now(), timeZone)}.
    </p>
  );
}
