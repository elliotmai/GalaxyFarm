"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { parentOf } from "@/app/(admin)/_components/nav-up";

/**
 * "‹ Cattle" — the way up, above every page that is not a room's own landing
 * (see `nav-up.ts` for where each goes).
 *
 * In the layout rather than in each screen, so no page can forget it and every
 * page puts it in the same place. It names the page this one sits under, not
 * the last page visited, so it reads the same however you arrived.
 */
const CURRENT = "gf:trail:current";
const PREVIOUS = "gf:trail:previous";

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
      if (current !== null && current !== pathname) sessionStorage.setItem(PREVIOUS, current);
      sessionStorage.setItem(CURRENT, pathname);
      setPrevious(sessionStorage.getItem(PREVIOUS) ?? undefined);
    } catch {
      // Private mode or a full store: Back falls back to the parent.
      setPrevious(undefined);
    }
  }, [pathname]);
  return previous;
}

export function BackLink() {
  const pathname = usePathname();
  const previous = usePreviousPage(pathname);
  const parent = parentOf(pathname, previous);
  if (parent === undefined) return null;

  return (
    <Link
      href={parent.href}
      data-up-link
      className="-ml-1 mb-1 inline-flex min-h-target max-w-full items-center gap-1 self-start rounded-density px-1 text-sm font-medium text-action hover:underline focus-visible:outline-2 focus-visible:outline-action"
    >
      <span aria-hidden="true" className="text-lg leading-none">
        ‹
      </span>
      <span className="truncate">{parent.label}</span>
      <span className="sr-only"> — up</span>
    </Link>
  );
}
