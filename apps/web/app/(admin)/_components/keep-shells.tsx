"use client";

import { useEffect } from "react";

import { KEEP_SHELLS, type KeptSurface } from "@/lib/shell-routes";

/** Long enough for the first sync to have the line to itself. */
export const KEEP_SHELLS_AFTER_MS = 8_000;

/**
 * Asks the service worker to put every owner screen on this device (audit J1),
 * so a screen never opened before still opens with no signal.
 *
 * Mounted in the owner's layout, so it only ever asks for a signed-in owner:
 * the worker fetches these pages with this person's session. The worker skips
 * what it already holds for this build and this person (`who`), so asking on
 * every open costs nothing.
 */
export function KeepShells({
  who,
  surface = "admin",
}: {
  readonly who: string;
  /** Whose screens to keep: the owner's app, the barn boards, or the breeder's pages. */
  readonly surface?: KeptSurface;
}) {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    let live = true;
    const ask = () => {
      if (!live || !navigator.onLine) return;
      void navigator.serviceWorker.ready
        .then((registration) =>
          registration.active?.postMessage({ type: KEEP_SHELLS, who, surface }),
        )
        .catch(() => undefined);
    };
    const timer = setTimeout(ask, KEEP_SHELLS_AFTER_MS);
    // Back in signal is when a run cut short by the pasture can finish.
    window.addEventListener("online", ask);
    return () => {
      live = false;
      clearTimeout(timer);
      window.removeEventListener("online", ask);
    };
  }, [who, surface]);
  return null;
}
