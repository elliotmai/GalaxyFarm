"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CaretLeft } from "@phosphor-icons/react/dist/ssr";

import { speciesHomeFor } from "@/app/(admin)/_components/nav-groups";
import { parentOf, type Parent } from "@/app/(admin)/_components/nav-up";
import { useUpOverride } from "@/app/(admin)/_components/up-override";

/**
 * "‹ Cattle" — the way up, above every page that is not a room's own landing
 * (see `nav-up.ts` for where each goes).
 *
 * In the layout rather than in each screen, so no page can forget it and every
 * page puts it in the same place. It names the page this one sits under, not
 * the last page visited, so it reads the same however you arrived.
 *
 * On a phone the way up lives in the top bar (`AdminNav`), which reads the same
 * hook, so the link here is for a laptop only and the two never show at once.
 */
const CURRENT = "gf:trail:current";
const PREVIOUS = "gf:trail:previous";
/** Set when the way up is taken, so the page it lands on does not point back down. */
const WENT_UP = "gf:trail:up";

/**
 * Remembers the page you were on before this one, for this tab only, so a
 * record can send Back to where it was opened from (see `originFor`).
 * Returns it after mount, so the first paint matches the server's.
 */
function usePreviousPage(pathname: string): string | undefined {
  const [previous, setPrevious] = useState<string | undefined>(undefined);
  useEffect(() => {
    try {
      const current = sessionStorage.getItem(CURRENT);
      if (sessionStorage.getItem(WENT_UP) === pathname) {
        // Came back up: the page below is not where this one was opened from.
        sessionStorage.removeItem(WENT_UP);
        sessionStorage.removeItem(PREVIOUS);
      } else if (current !== null && current !== pathname) {
        sessionStorage.setItem(PREVIOUS, current);
      }
      sessionStorage.setItem(CURRENT, pathname);
      setPrevious(sessionStorage.getItem(PREVIOUS) ?? undefined);
    } catch {
      // Private mode or a full store: Back falls back to the parent.
      setPrevious(undefined);
    }
  }, [pathname]);
  return previous;
}

/**
 * The way up for this page, or nothing on a room's own page. Shared by the
 * laptop link below and the phone's top bar.
 */
export function useUpParent(): Parent | undefined {
  const pathname = usePathname();
  const previous = usePreviousPage(pathname);
  // A page that knows better than its address (a pet, by species) has said so.
  return useUpOverride(pathname) ?? parentOf(pathname, previous);
}

/**
 * Records that the way up was taken, so the page it lands on does not point
 * back down. Called by both the laptop link and the phone's top bar.
 */
export function markWentUp(href: string): void {
  try {
    sessionStorage.setItem(WENT_UP, href);
  } catch {
    // Private mode: the label may point back down; Back still works.
  }
}

/**
 * The way up, on the laptop. The phone shows it in its top bar instead.
 *
 * Not over an animal page's species switch: its All cell goes where this
 * would, one row lower, so the link would only be a sixth row above the herd
 * (audit, 2026-12-14).
 */
export function BackLink() {
  const parent = useUpParent();
  const pathname = usePathname();
  if (parent === undefined || speciesHomeFor(pathname) !== undefined) return null;

  return (
    <Link
      href={parent.href}
      data-up-link
      onClick={() => markWentUp(parent.href)}
      className="-ml-1 mb-1 hidden min-h-target max-w-full items-center gap-1 self-start rounded-density px-1 text-sm font-medium text-action hover:underline focus-visible:outline-2 focus-visible:outline-action md:inline-flex"
    >
      <CaretLeft aria-hidden size={18} weight="bold" className="shrink-0" />
      <span className="truncate">{parent.label}</span>
      <span className="sr-only"> — up</span>
    </Link>
  );
}
