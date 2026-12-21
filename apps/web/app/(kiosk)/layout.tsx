import type { Viewport } from "next";

import type { Ulid } from "@galaxy-farm/core";
import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";

import { KeepShells } from "@/app/(admin)/_components/keep-shells";
import { NoSignalNote } from "@/app/(admin)/_components/no-signal-note";
import { KeptTapsProvider, KioskSignal } from "@/app/(kiosk)/kiosk/_components/kept-taps";
import { KioskBackFallback } from "@/app/(kiosk)/kiosk/_components/kiosk-back-fallback";
import { KioskNav } from "@/app/(kiosk)/kiosk/_components/kiosk-nav";
import { PwaShell } from "@/app/_components/pwa-shell";
import { SyncProvider } from "@/app/_components/sync-provider";
import { currentActor } from "@/lib/auth";
import { withDeadline } from "@/lib/deadline";
import { findDevice } from "@/lib/device-store";
import { kioskBoardFor } from "@/lib/kiosk-boards";

import "./kiosk.css";
import { DayKeyed } from "@/app/_components/day-keyed";
import { RefreshOnOpen } from "@/app/_components/refresh-on-open";
import { OpenSnapshotBoot, OpenSnapshotKeeper } from "@/app/_components/open-snapshot";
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

/**
 * kiosk surface. Daylight by default, night when the screen is set to it
 * (spec §8 v0.9) — this is the surface `flying-night` was drawn for. A barn
 * screen at four in the morning during calving is the one place in this app
 * where a white page is not neutral but a torch in the face.
 *
 * Density is fixed here, and only here. A kiosk is a known screen at a known
 * distance, pressed with a gloved hand in February — 64px targets, not
 * whatever the viewport width would have suggested. Every other surface lets
 * the viewport decide.
 */
export default async function KioskLayout({ children }: { children: React.ReactNode }) {
  const actor = await currentActor();

  // No redirect here the way the other surfaces do it: this layout wraps
  // `/kiosk/pair` too, and `middleware.ts` carries the one exception that lets
  // a signed-out screen reach it — pairing, and resuming from the token a
  // paired screen holds, are how it gets a session at all. Rendering the bare
  // shell rather than a wall is what makes that exception usable, and a real
  // session past this point is guaranteed for every other route the
  // middleware already gates.
  if (actor === undefined) {
    return (
      <div
        className="gf-kiosk-frame"
        data-surface="kiosk"
        data-theme="flying-auto"
        data-density="kiosk"
      >
        {/* First thing a keyboard reaches: past the corner, straight to the board. */}
        <a
          href="#main"
          className="sr-only z-50 rounded-density bg-panel px-4 py-3 font-semibold text-action focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
        >
          Skip to the page
        </a>
        <main id="main" tabIndex={-1} className="gf-kiosk-main">
          {children}
        </main>
        <PwaShell unattended offerInstall={false} />
      </div>
    );
  }

  /*
   * A screen locked to one board (the office tablet, say) shows that board and
   * nothing else. The kiosk home already redirects it; without this the
   * masthead still offered every other board one tap away, which is the
   * opposite of the simple screen the lock was asked for. A failed read keeps
   * the nav: an unlocked-looking screen is the safe way to be wrong.
   */
  const locked =
    actor.role === "kiosk" && actor.deviceId !== undefined
      ? await withDeadline(findDevice(actor.deviceId as Ulid), "the kiosk device")
          .then((device) => kioskBoardFor(device?.lockedToBoard) !== undefined)
          .catch(() => false)
      : false;
  // Someone signed in came from the farm app; an unlocked paired screen may
  // open it (the owner, 2026-12-14: the barn tablet records everything).
  const mayOpenApp =
    actor.role === "owner" || actor.role === "member" || (actor.role === "kiosk" && !locked);

  return (
    <div
      className="gf-kiosk-frame"
      data-surface="kiosk"
      data-theme="flying-auto"
      data-density="kiosk"
    >
      {/* First thing a keyboard reaches: past the corner, straight to the board. */}
      <a
        href="#main"
        className="sr-only z-50 rounded-density bg-panel px-4 py-3 font-semibold text-action focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Skip to the page
      </a>
      {/* A screen that reloads (a new build, a power cut) comes back on the
          board it was showing rather than on a skeleton (lib/open-snapshot.ts). */}
      <OpenSnapshotBoot scope={snapshotScope("kiosk", actor.deviceId ?? actor.id)} />
      <RefreshOnOpen />
      {/* Every board, on the screen before the signal drops (audit J1, for the barn). */}
      <KeepShells who={actor.deviceId ?? actor.id} surface="kiosk" />
      <OpenSnapshotKeeper
        surface="kiosk"
        scope={snapshotScope("kiosk", actor.deviceId ?? actor.id)}
      />
      {/* The boards' own writes go through the server actions in
          `kiosk/_actions.ts`. An unlocked paired screen also records in the
          farm app (the owner, 2026-12-14), so its outbox can hold work to
          send from here too; a locked one never has any, and `/api/sync/push`
          refuses it. Pulling stays on regardless of role: reads are the
          entire reason a barn screen keeps a local store. */}
      <SyncProvider pushEnabled={mayOpenApp} quietOvernight>
        <ToastProvider>
          {/* A tap made with no signal is kept on the screen and sent when it
              is back (decision 100). The masthead sits inside so it can say
              how many are waiting. */}
          <KeptTapsProvider who={actor.deviceId ?? actor.id}>
            {/* No masthead: a barn screen is the board and nothing else. The
                way back to the boards is on each board; the signal and the
                way to the farm app are small and sit over the corner. */}
            <div className="gf-kiosk-corner">
              <KioskSignal />
              {locked ? null : (
                <KioskNav
                  app={
                    actor.role === "owner" || actor.role === "member"
                      ? "back"
                      : mayOpenApp
                        ? "open"
                        : undefined
                  }
                />
              )}
            </div>
            {locked ? null : <KioskBackFallback />}
            <ConfirmProvider>
              <main id="main" tabIndex={-1} className="gf-kiosk-main">
                <NoSignalNote renderedAt={Date.now()} className="mb-3 text-base text-muted" />
                <DayKeyed>{children}</DayKeyed>
              </main>
            </ConfirmProvider>
          </KeptTapsProvider>
        </ToastProvider>
      </SyncProvider>
      {/* `unattended`: a screen on a barn wall is never reloaded by hand, so it
          applies a new build itself once it has sat untouched for a minute.
          Both branches carry it — a screen waiting to be paired is on the same
          wall and needs the same treatment. */}
      <PwaShell unattended offerInstall={false} />
    </div>
  );
}
