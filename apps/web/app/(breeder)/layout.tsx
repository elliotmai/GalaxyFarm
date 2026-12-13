import type { Viewport } from "next";

import { FALLBACK_FARM_NAME } from "@galaxy-farm/core";
import { ToastProvider, Wordmark } from "@galaxy-farm/ui";

import { OpenSnapshotBoot, OpenSnapshotKeeper } from "@/app/_components/open-snapshot";
import { PwaShell } from "@/app/_components/pwa-shell";
import { KeepShells } from "@/app/(admin)/_components/keep-shells";
import { BrowserNoSignalNote } from "@/app/(admin)/_components/no-signal-note";
import { RefreshOnOpen } from "@/app/_components/refresh-on-open";
import { currentActor } from "@/lib/auth";
import { snapshotScope } from "@/lib/open-snapshot";
import { SurfaceUp } from "@/app/(account)/_components/surface-up";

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

export default async function BreederLayout({ children }: { children: React.ReactNode }) {
  const actor = await currentActor();
  const snapshot =
    actor === undefined ? undefined : snapshotScope("breeder", actor.breederLinkId ?? actor.id);
  return (
    <div data-surface="breeder" data-theme="flying-auto" data-density="kiosk">
      {snapshot === undefined ? null : <OpenSnapshotBoot scope={snapshot} />}
      {/* The same iron band as the barn screens, so Dad's page is plainly the
          farm's and not a bare web form. */}
      <header data-theme="flying-iron" data-density="kiosk" className="border-b border-rule">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-density py-3">
          <Wordmark farmName={farmName} size="small" />
        </div>
      </header>
      {/* Toasts: what he just did is confirmed at the bottom edge, where his
          thumb is, with Undo (audit G2). The room under the last row is for
          that: at the end of the page the row he taps next (Tank, Groups,
          Office) clears the confirmation instead of sitting under it for the
          ten seconds Undo is offered. */}
      <ToastProvider>
        <main className="mx-auto flex max-w-6xl flex-col gap-density p-density pb-28">
          <SurfaceUp />
          {/* His pages are drawn on the server, so with no signal they are the
              last copy, and say when it loaded (audit J2, for the link). */}
          <BrowserNoSignalNote renderedAt={Date.now()} className="text-base text-muted" />
          {children}
        </main>
      </ToastProvider>
      {/* Opens from the copy on the device (app/sw.ts), so the server-drawn
          parts are asked for again on open and on coming back. */}
      <RefreshOnOpen />
      {/* All of his pages, kept on the phone before the signal drops (audit J1). */}
      {actor === undefined ? null : (
        <KeepShells who={actor.breederLinkId ?? actor.id} surface="breeder" />
      )}
      {snapshot === undefined ? null : <OpenSnapshotKeeper surface="breeder" scope={snapshot} />}
      <PwaShell />
    </div>
  );
}
