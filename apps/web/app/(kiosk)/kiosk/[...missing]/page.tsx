import { notFound } from "next/navigation";

export const metadata = { title: "Page not found" };

/**
 * Every `/kiosk/...` address that is not a board. An unmatched address would
 * otherwise get the site-wide page with no board nav; raising it from inside
 * the kiosk layout is what shows `(kiosk)/not-found.tsx` instead.
 */
export default function KioskMissing() {
  notFound();
}
