"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "@phosphor-icons/react/dist/ssr";

import { KIOSK_BOARDS } from "@/lib/kiosk-boards";

/**
 * The board switcher, on every board.
 *
 * A board used to end in a small "← Kiosk" link, so getting from the chores to
 * the eggs was two taps through a picker. Here every board is one tap from
 * every other, and the one you are on is marked. Home is the wordmark's job.
 */
export function KioskNav({ backToApp = false }: { readonly backToApp?: boolean } = {}) {
  const pathname = usePathname();
  // Home is the boards as big doors: the same list in the masthead is a
  // second copy of it (audit C10). Back to the app stays.
  if (pathname === "/kiosk") {
    return backToApp ? (
      <nav aria-label="Boards" className="gf-kiosk-nav">
        <Link href="/admin" prefetch className="gf-kiosk-nav__app">
          <ArrowLeft aria-hidden size={18} weight="bold" />
          Back to app
        </Link>
      </nav>
    ) : null;
  }

  return (
    <nav aria-label="Boards" className="gf-kiosk-nav">
      <Link href="/kiosk" prefetch aria-current={pathname === "/kiosk" ? "page" : undefined}>
        Home
      </Link>
      {KIOSK_BOARDS.map((board) => (
        <Link
          key={board.slug}
          href={board.route}
          prefetch
          aria-current={pathname.startsWith(board.route) ? "page" : undefined}
        >
          {board.short}
        </Link>
      ))}
      {/* Someone signed in who came here from the app's rail gets a way back
          to it. A paired barn screen has no app to go back to. */}
      {backToApp ? (
        <Link href="/admin" prefetch className="gf-kiosk-nav__app">
          <ArrowLeft aria-hidden size={18} weight="bold" />
          Back to app
        </Link>
      ) : null}
    </nav>
  );
}
