"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

import { loadedWords } from "@/app/_components/keep-last-good";
import { useSyncStatus } from "@/app/_components/sync-provider";
import { drawsOnServer } from "@/lib/shell-routes";

/**
 * On a page that draws from the server, says when its copy loaded while there
 * is no signal (audit J2). Renders nothing online, and nothing on a page that
 * draws from the device, which works the same with or without signal.
 */
export function NoSignalNote({ renderedAt }: { readonly renderedAt: number }) {
  const pathname = usePathname();
  const { offline } = useSyncStatus();
  const [loadedAt, setLoadedAt] = useState(renderedAt);
  const seen = useRef(pathname);

  // Going somewhere new while online loads the page again, so its copy is new.
  useEffect(() => {
    if (seen.current === pathname) return;
    seen.current = pathname;
    if (!offline) setLoadedAt(Date.now());
  }, [pathname, offline]);

  if (!offline || !drawsOnServer(pathname)) return null;
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <p role="status" className="text-sm text-muted">
      No signal. Showing what loaded at {loadedWords(loadedAt, Date.now(), timeZone)}.
    </p>
  );
}
