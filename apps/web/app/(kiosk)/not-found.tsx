import Link from "next/link";

import { buttonClass } from "@galaxy-farm/ui";

/**
 * A wrong address on a barn screen. Drawn inside the kiosk layout, so the
 * boards stay one tap away across the top: a full-screen tablet has no address
 * bar to fix a typo with.
 */
export default function KioskNotFound() {
  return (
    <div className="flex flex-col items-center gap-density py-12 text-center">
      <h1 className="text-ink">That page is not here.</h1>
      <p className="text-density text-muted">Pick a board, or go back to the start.</p>
      <Link href="/kiosk" className={buttonClass("primary")}>
        Kiosk home
      </Link>
    </div>
  );
}
