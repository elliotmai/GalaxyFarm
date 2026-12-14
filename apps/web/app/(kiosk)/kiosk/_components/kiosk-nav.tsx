"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AppWindow, ArrowLeft } from "@phosphor-icons/react/dist/ssr";

import { KIOSK_BOARDS } from "@/lib/kiosk-boards";

/**
 * The board switcher, on every board.
 *
 * A board used to end in a small "← Kiosk" link, so getting from the chores to
 * the eggs was two taps through a picker. Here every board is one tap from
 * every other, and the one you are on is marked. Home is the wordmark's job.
 */
export function KioskNav({
  app,
}: {
  /**
   * "back" for someone signed in who came here from the farm app's rail;
   * "open" for a paired barn screen that is not locked to one board (the
   * owner, 2026-12-14: it records everything a person can, in the farm app).
   */
  readonly app?: "back" | "open" | undefined;
} = {}) {
  const pathname = usePathname();
  const appLink =
    app === undefined ? null : (
      <Link href="/admin" prefetch className="gf-kiosk-nav__app">
        {app === "back" ? (
          <>
            <ArrowLeft aria-hidden size={18} weight="bold" />
            Back to app
          </>
        ) : (
          <>
            <AppWindow aria-hidden size={18} weight="bold" />
            Farm app
          </>
        )}
      </Link>
    );
  // Home is the boards as big doors: the same list in the masthead is a
  // second copy of it (audit C10). The way back to the app stays; a paired
  // screen's way in is a door of its own there.
  if (pathname === "/kiosk") {
    return app !== "back" ? null : (
      <nav aria-label="Boards" className="gf-kiosk-nav">
        {appLink}
      </nav>
    );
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
      {/* Someone signed in who came from the app's rail gets a way back to
          it; an unlocked paired screen gets a way in. */}
      {appLink}
    </nav>
  );
}
