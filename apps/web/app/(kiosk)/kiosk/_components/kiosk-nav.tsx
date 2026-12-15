"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "@phosphor-icons/react/dist/ssr";

/**
 * The one door out of the boards, on the picker only.
 *
 * A barn screen is full screen: no bar over the boards, and each board has its
 * own way back to the picker. What is left is the way to the farm app — "Back
 * to app" for someone signed in who came from its rail, "Farm app" for an
 * unlocked paired screen (the owner, 2026-12-14) — and it sits in the corner
 * of the picker, not over every board.
 */
export function KioskNav({
  app,
}: {
  readonly app?: "back" | "open" | undefined;
} = {}) {
  const pathname = usePathname();
  // The paired screen's picker already has a Farm app tile of its own.
  if (pathname !== "/kiosk" || app !== "back") return null;
  return (
    <nav aria-label="Farm app" className="gf-kiosk-nav">
      <Link href="/admin" prefetch>
        <ArrowLeft aria-hidden size={18} weight="bold" />
        Back to app
      </Link>
    </nav>
  );
}
