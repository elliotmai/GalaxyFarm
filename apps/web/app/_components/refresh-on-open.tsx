"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * How long the app has to have been in the background before coming back
 * re-asks the server. Flicking to a text and back is not worth a request.
 */
export const RESUME_REFRESH_AFTER_MS = 30_000;

/**
 * How often an open screen re-asks the server on its own. A household or barn
 * screen is never "resumed": it stays on for days, so a refresh that runs only
 * on open and resume left the server-drawn parts as they were that morning.
 */
export const OPEN_REFRESH_EVERY_MS = 5 * 60_000;

/** How long the server gets to answer before a refresh is skipped. */
export const PING_TIMEOUT_MS = 5_000;

/**
 * Whether the server answers right now. Asked before every refresh.
 *
 * Next turns a refresh that cannot reach the server into a full page load. On
 * a screen opened from the device with no signal, that load ends in the same
 * refresh again, and the page reloaded itself many times a second (audit J1).
 * Any answer counts, a refusal included: it is the server that gave it.
 */
export async function serverAnswers(): Promise<boolean> {
  if (!navigator.onLine) return false;
  try {
    await fetch("/api/ping", { cache: "no-store", signal: AbortSignal.timeout(PING_TIMEOUT_MS) });
    return true;
  } catch {
    return false;
  }
}

/**
 * Re-asks the server right after the app opens, and again whenever it comes
 * back to the front.
 *
 * The household and kiosk screens open from the document cached on the device
 * (see `app/sw.ts`), so anything the server rendered into it, such as the
 * office board, may be from the last visit. One quiet refresh brings those
 * pieces up to date without holding the screen back; everything else already
 * comes from the local store, which the sync loop pulls on the same moments.
 *
 * Coming back matters as much as opening. A home-screen app on a phone is
 * mostly *resumed*, not reloaded: iOS keeps the page alive in the background
 * and shows it again as it was, so a refresh that only ran on mount left the
 * server-drawn parts as they were hours earlier. `pageshow` with `persisted`
 * covers a browser restoring the page from its back-forward cache, which
 * fires no visibility change at all. And a screen opened with no signal is
 * refreshed when the signal comes back.
 */
export function RefreshOnOpen() {
  const router = useRouter();
  useEffect(() => {
    let live = true;
    const refresh = () => {
      void serverAnswers().then((answers) => {
        if (live && answers) router.refresh();
      });
    };
    refresh();

    let hiddenAt: number | undefined;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt !== undefined && Date.now() - hiddenAt >= RESUME_REFRESH_AFTER_MS) {
        refresh();
      }
      hiddenAt = undefined;
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) refresh();
    };

    // A screen that never goes to the background still refreshes. It runs even
    // when the page reports hidden: some screens report that wrongly and never
    // announce coming back.
    const every = setInterval(refresh, OPEN_REFRESH_EVERY_MS);

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("online", refresh);
    return () => {
      live = false;
      clearInterval(every);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [router]);
  return null;
}
