"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * How long a pending bar may stay up without the route changing. A click that
 * does not navigate (a link to the page you are on, a blocked popup) must not
 * leave the bar running forever.
 */
export const ROUTE_PENDING_GIVE_UP_MS = 12_000;

/**
 * Whether a click on this anchor will change the admin route. Only plain
 * same-origin link clicks that land on a different path or query count: a new
 * tab, a download, another origin, or a hash on the current page do not move
 * the route, so they must not start the bar.
 */
export function isRouteChangingLink(anchor: HTMLAnchorElement, here: Location): boolean {
  if (anchor.target !== "" && anchor.target !== "_self") return false;
  if (anchor.hasAttribute("download")) return false;
  const url = new URL(anchor.href, here.href);
  if (url.origin !== here.origin) return false;
  return url.pathname !== here.pathname || url.search !== here.search;
}

/**
 * A thin progress line across the top of the admin surface, shown from the
 * moment an internal link is clicked until the route changes.
 *
 * Why this and not a `loading.tsx` skeleton: a Suspense fallback in the route
 * segment is committed during hydration when the page's chunks are still
 * loading, and that is what produced React error #418 on the first admin load
 * after sign-in. This component does not suspend and is not in the server
 * markup at all — it renders nothing until it has mounted — so it cannot
 * mismatch the server render either.
 *
 * It is fixed to the top edge, so it does not move anything. The colour is the
 * theme's action token, and the motion is switched off for a reduced-motion
 * preference (see `.gf-route-pending` in globals.css).
 */
export function RoutePendingBar() {
  const [mounted, setMounted] = useState(false);
  const [pending, setPending] = useState(false);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const route = `${pathname}?${searchParams.toString()}`;

  useEffect(() => {
    setMounted(true);
  }, []);

  // The route has changed, so the page we were waiting for is on its way in.
  useEffect(() => {
    setPending(false);
  }, [route]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!(event.target instanceof Element)) return;
      const anchor = event.target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (isRouteChangingLink(anchor, window.location)) setPending(true);
    }
    // Capture, so this runs before the Link's own handler can cancel the click.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setPending(false), ROUTE_PENDING_GIVE_UP_MS);
    return () => window.clearTimeout(timer);
  }, [pending]);

  if (!mounted || !pending) return null;

  return (
    <div
      role="progressbar"
      aria-label="Loading page"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px] overflow-hidden"
    >
      <div className="gf-route-pending h-full w-full origin-left bg-action" />
    </div>
  );
}
