import type { Viewport } from "next";

import { FALLBACK_FARM_NAME } from "@galaxy-farm/core";
import { Wordmark } from "@galaxy-farm/ui";

import { PwaShell } from "@/app/_components/pwa-shell";

/** The same browser chrome as the other phone surfaces, following the device. */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0F1419" },
    { media: "(prefers-color-scheme: light)", color: "#F4EEE3" },
  ],
};

/**
 * The breeder's surface (spec §5.2). Kiosk density on purpose: big type and
 * big targets, read at arm's length in a pen, by someone who never asked for
 * an app.
 */
const farmName = process.env["NEXT_PUBLIC_FARM_NAME"] ?? FALLBACK_FARM_NAME;

export default function BreederLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-surface="breeder" data-theme="flying-auto" data-density="kiosk">
      {/* The same iron band as the barn screens, so Dad's page is plainly the
          farm's and not a bare web form. */}
      <header data-theme="flying-iron" data-density="kiosk" className="border-b border-rule">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-density py-3">
          <Wordmark farmName={farmName} size="small" />
        </div>
      </header>
      <main className="mx-auto flex max-w-6xl flex-col gap-density p-density">{children}</main>
      <PwaShell />
    </div>
  );
}
