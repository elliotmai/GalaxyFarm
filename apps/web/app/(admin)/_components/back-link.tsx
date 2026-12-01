"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { parentOf } from "@/app/(admin)/_components/nav-up";

/**
 * "‹ Cattle" — the way up, above every page that is not a room's own landing
 * (see `nav-up.ts` for where each goes).
 *
 * In the layout rather than in each screen, so no page can forget it and every
 * page puts it in the same place. It names the page this one sits under, not
 * the last page visited, so it reads the same however you arrived.
 */
export function BackLink() {
  const pathname = usePathname();
  const parent = parentOf(pathname);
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
