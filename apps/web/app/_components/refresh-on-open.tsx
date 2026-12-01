"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * How long the app has to have been in the background before coming back
 * re-asks the server. Flicking to a text and back is not worth a request.
 */
export const RESUME_REFRESH_AFTER_MS = 30_000;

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
 * fires no visibility change at all.
 */
export function RefreshOnOpen() {
  const router = useRouter();
  useEffect(() => {
    router.refresh();

    let hiddenAt: number | undefined;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt !== undefined && Date.now() - hiddenAt >= RESUME_REFRESH_AFTER_MS) {
        router.refresh();
      }
      hiddenAt = undefined;
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) router.refresh();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [router]);
  return null;
}
