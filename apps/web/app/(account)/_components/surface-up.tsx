"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CaretLeft } from "@phosphor-icons/react/dist/ssr";

import { markWentUp, useUpParent } from "@/app/(admin)/_components/back-link";

/**
 * The way up on the surfaces outside the admin rail: the portal, the breeder
 * link, and the public pages (redesign: audit flow "every page leavable").
 *
 * `BackLink` is hidden below `md` because the admin phone bar carries the way
 * up. These surfaces have no such bar, so this link shows at every width, with
 * a 44px target. The parent comes from `useUpParent`, so it reads the same
 * table the admin shell does (`surfaceParentOf`).
 *
 * Addresses that would loop are listed here rather than in the parent table:
 * `/breeder/link` climbs to `/breeder`, which sends a signed-out visitor back
 * to the link; `/kiosk/pair` is the screen's own door, not a page under one.
 * `/eggs` is for customers who only came to order: no way off the page.
 */
const NO_UP: readonly string[] = ["/breeder/link", "/kiosk/pair", "/eggs"];

export function SurfaceUp({ hidden = false }: { readonly hidden?: boolean } = {}) {
  const pathname = usePathname();
  const parent = useUpParent();
  if (hidden || parent === undefined || NO_UP.includes(pathname)) return null;

  return (
    <nav aria-label="Way up" className="flex">
      <Link
        href={parent.href}
        data-up-link
        onClick={() => markWentUp(parent.href)}
        className="-ml-1 inline-flex min-h-target max-w-full items-center gap-1 self-start rounded-density px-1 text-base font-medium text-action hover:underline focus-visible:outline-2 focus-visible:outline-action"
      >
        <CaretLeft aria-hidden size={20} weight="bold" className="shrink-0" />
        <span className="truncate">{parent.label}</span>
        <span className="sr-only"> — up</span>
      </Link>
    </nav>
  );
}
