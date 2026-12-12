import type { Viewport } from "next";

import { FALLBACK_FARM_NAME } from "@galaxy-farm/core";
import { Wordmark } from "@galaxy-farm/ui";

import { OpenSnapshotBoot, OpenSnapshotKeeper } from "@/app/_components/open-snapshot";
import { PwaShell } from "@/app/_components/pwa-shell";
import { RefreshOnOpen } from "@/app/_components/refresh-on-open";
import { currentActor } from "@/lib/auth";
import { snapshotScope } from "@/lib/open-snapshot";

/**
 * The browser chrome, matched to the surface (spec §8 v0.9).
 *
 * This surface runs `flying-auto`, so on a device set to dark the page is the
 * night canvas — and the root layout's light chrome would sit above it as a
 * bar of the wrong color across the top of every screen. Overridden here
 * rather than at the root because `/account` and the public pages stay light
 * whatever the device says.
 */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0F1419" },
    { media: "(prefers-color-scheme: light)", color: "#F4EEE3" },
  ],
};

const farmName = process.env["NEXT_PUBLIC_FARM_NAME"] ?? FALLBACK_FARM_NAME;

/**
 * sitter surface. Daylight by default, night when the device is set to it
 * (spec §8 v0.9) — a housesitter is doing the same chores at the same hours on
 * their own phone, so they get the same treatment the owner does.
 */
export default async function SitterLayout({ children }: { children: React.ReactNode }) {
  const actor = await currentActor();
  const snapshot = actor === undefined ? undefined : snapshotScope("sitter", actor.id);
  return (
    <div data-surface="sitter" data-theme="flying-auto">
      {snapshot === undefined ? null : <OpenSnapshotBoot scope={snapshot} />}
      {/* The farm's navy bar, as on every other surface: a guest can see whose
          page this is before reading a word of it. */}
      <header data-theme="flying-iron" className="border-b border-rule bg-panel">
        <div className="mx-auto flex min-h-12 w-full max-w-2xl items-center px-4">
          <Wordmark farmName={farmName} size="small" />
        </div>
      </header>
      {children}
      {/* Opens from the copy on the device (app/sw.ts), so the server-drawn
          parts are asked for again on open and on coming back. */}
      <RefreshOnOpen />
      {snapshot === undefined ? null : <OpenSnapshotKeeper surface="sitter" scope={snapshot} />}
      <PwaShell />
    </div>
  );
}
