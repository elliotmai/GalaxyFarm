"use client";

import { CaretLeft } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * A way back to the list of boards on every kiosk page (Eli, 2026-12-15).
 *
 * Boards draw their own back square in their header. This one is the net under
 * them: it shows on a page that has none (a loading skeleton, a failed read, a
 * guide opened inside a board) and hides itself the moment a header back is on
 * the page, so no page shows two (`.gf-kiosk-back`, kiosk.css). Not on the list
 * itself, and not while pairing, where there is no list to go back to yet.
 */
export function KioskBackFallback() {
  const pathname = usePathname();
  if (pathname === "/kiosk" || pathname.startsWith("/kiosk/pair")) return null;
  return (
    <Link href="/kiosk" prefetch className="gf-kiosk-fallback-back">
      <CaretLeft aria-hidden size={24} weight="bold" />
      All boards
    </Link>
  );
}
