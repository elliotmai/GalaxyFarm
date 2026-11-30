import type { Viewport } from "next";

import { PwaShell } from "@/app/_components/pwa-shell";

/** The same browser chrome as the other phone surfaces, following the device. */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0F1419" },
    { media: "(prefers-color-scheme: light)", color: "#F5F6F8" },
  ],
};

/**
 * The breeder's surface (spec §5.2). Kiosk density on purpose: big type and
 * big targets, read at arm's length in a pen, by someone who never asked for
 * an app.
 */
export default function BreederLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-surface="breeder" data-theme="flying-auto" data-density="kiosk">
      <main className="mx-auto flex max-w-3xl flex-col gap-density p-density">{children}</main>
      <PwaShell />
    </div>
  );
}
