import type { Viewport } from "next";
import { redirect } from "next/navigation";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";

import { AdminNav, BottomTabs } from "@/app/(admin)/_components/admin-nav";
import { BackLink } from "@/app/(admin)/_components/back-link";
import { FirstSyncGate } from "@/app/(admin)/_components/first-sync-gate";
import { KeepShells } from "@/app/(admin)/_components/keep-shells";
import { MoreMenuProvider } from "@/app/(admin)/_components/more-menu";
import { NoSignalNote } from "@/app/(admin)/_components/no-signal-note";
import { SaleJobsProvider } from "@/app/(admin)/_components/sale-jobs";
import { SearchPaletteProvider } from "@/app/(admin)/_components/search-palette";
import { ShareProvider } from "@/app/(admin)/_components/share-button";
import { ThemeSync } from "@/app/(admin)/_components/theme-sync";
import { APPEARANCE_BOOT_SCRIPT } from "@/lib/appearance-boot";
import { Refreshable } from "@/app/(admin)/_components/refreshable";
import { SectionStrip } from "@/app/(admin)/_components/section-strip";
import { SpeciesStrip } from "@/app/(admin)/_components/species-switcher";
import { OpenInAppHint } from "@/app/_components/open-in-app-hint";
import { PwaShell } from "@/app/_components/pwa-shell";
import { SyncProvider } from "@/app/_components/sync-provider";
import { currentActor } from "@/lib/auth";
import { FALLBACK_FARM_NAME } from "@galaxy-farm/core";
import { RefreshOnOpen } from "@/app/_components/refresh-on-open";
import { RoutePendingBar } from "@/app/(admin)/_components/route-pending-bar";
import { OpenSnapshotBoot, OpenSnapshotKeeper } from "@/app/_components/open-snapshot";
import { snapshotScope } from "@/lib/open-snapshot";

/**
 * The browser chrome, matched to the surface (spec §8 v0.9).
 *
 * Light, because the surface is light unless a device opts out in Settings —
 * and a dark bar over a light page, which is what following the device's own
 * scheme gave a phone set to dark, reads as a broken page.
 */
export const viewport: Viewport = {
  themeColor: "#1B3A5C",
};

/**
 * The admin surface. Light by default; each device can choose dark or "match
 * the device" in Settings (see `lib/appearance.ts`).
 *
 * The session is checked here as well as in the middleware. Middleware is a
 * routing concern and can be bypassed by anything that reaches a server
 * component another way; this is the layer that actually has the actor.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin");
  // A paired barn screen opens the farm app (the owner, 2026-12-14), unless it
  // is locked to one board, or could not be looked up just now: then it goes
  // back to its boards (`boardLocked`, from `currentActor`).
  if (actor.role === "kiosk" && (actor.deviceId === undefined || actor.boardLocked === true)) {
    redirect("/kiosk");
  }

  // Farm name is a BrandingConfig value (§5.1), edited in Settings and stored
  // on the device. This is only the first paint: `AdminNav` reads the stored
  // name itself and prefers it. A server component cannot — the value lives in
  // IndexedDB, and reading it from Postgres here would put a database round
  // trip in front of every admin page, which is the one thing §4.2 spends the
  // whole local-first design avoiding.
  const farmName = process.env["NEXT_PUBLIC_FARM_NAME"] ?? FALLBACK_FARM_NAME;
  const snapshot = snapshotScope("admin", actor.id);

  return (
    // Light unless this device chose otherwise in Settings › Appearance. The
    // first child script applies a stored choice before paint; `ThemeSync`
    // follows changes after that. The attribute is expected to differ from
    // the server's on a device set to dark, hence the suppressed warning.
    <div data-surface="admin" data-theme="flying-day" suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: APPEARANCE_BOOT_SCRIPT }} />
      {/* Paints the last copy of this screen before the app has booted, so an
          open shows the farm rather than a skeleton (lib/open-snapshot.ts). */}
      <OpenSnapshotBoot scope={snapshot} />
      <ThemeSync />
      <RoutePendingBar />
      <RefreshOnOpen />
      <KeepShells who={actor.id} />
      <OpenSnapshotKeeper surface="admin" scope={snapshot} />
      <SyncProvider>
        <ToastProvider>
          <ConfirmProvider>
            <SaleJobsProvider propertyId={actor.propertyId} actorId={actor.id}>
              <SearchPaletteProvider propertyId={actor.propertyId} actorId={actor.id}>
                <ShareProvider>
                  {/* Inside Share: the More menu holds the share button. */}
                  <MoreMenuProvider>
                    <div className="flex min-h-screen flex-col md:flex-row">
                      {/*
                Sticky and full height so the sidebar scrolls in its own right.
                That is what preserves its position across a navigation: the
                layout does not remount, so the scrolled element survives — and
                a nav that jumps back to the top every time you click a link is
                the thing that makes a long list unusable.
              */}
                      {/*
                Sticky on both, for two different reasons. On a laptop it is a
                full-height column that scrolls in its own right, which is what
                preserves its position across a navigation — the layout does
                not remount, so the scrolled element survives, and a nav that
                jumps to the top on every click makes a long list unusable.

                On a phone it is the navy bar: the farm name or the way up,
                the sync state, Ask and More. Sticking that means the way out of a page is still
                on screen forty rows into the herd, rather than back at the top
                where you would have to scroll to reach it.
              */}
                      {/* First thing a keyboard reaches: past the nav, straight to the page. */}
                      <a
                        href="#main"
                        className="sr-only z-50 rounded-density bg-panel px-4 py-3 font-semibold text-action focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
                      >
                        Skip to the page
                      </a>
                      <aside
                        data-theme="flying-iron"
                        className="sticky top-0 z-20 border-b border-rule bg-panel md:h-screen md:w-64 md:shrink-0 md:border-b-0 md:border-r"
                      >
                        <AdminNav propertyId={actor.propertyId} farmName={farmName} />
                      </aside>
                      {/* Tighter gutters on a phone: 14px of padding either side of a
                  375px screen is 7% of the width, and every table and form
                  inside is competing for the rest. */}
                      {/* The bottom padding on a phone clears the tab bar and the
                  home-indicator inset, so the last row of a list scrolls clear
                  of it rather than under it. Nothing else floats. */}
                      {/* Capped on a wide monitor: past ~80rem a row of text or a list
                  stretches so far that the eye loses the line, and the
                  controls at the right edge drift away from what they act on. */}
                      <main
                        id="main"
                        tabIndex={-1}
                        className="mx-auto w-full min-w-0 max-w-[80rem] flex-1 px-3 pb-[calc(5.5rem+var(--safe-bottom))] pt-density md:p-density md:pb-density"
                      >
                        <OpenInAppHint />
                        <Refreshable>
                          {/*
                    In the layout rather than in each screen, so a page cannot
                    forget it and so it survives a navigation without
                    remounting — which is what keeps a thirteen-tab strip from
                    losing its scroll every time you change view.
                  */}
                          {/*
                    The way back, in the same place on every page that has one
                    — above the strip, where a thumb looks for it.
                  */}
                          <BackLink />
                          {/* On an animal page the species switch is the room's
                          row, above the section's own tabs; its All cell is
                          the way up there, so BackLink steps aside. */}
                          <SpeciesStrip propertyId={actor.propertyId} />
                          <SectionStrip />
                          {/* When this page was drawn, for the screens that show the
                          server's copy with no signal (audit J2). */}
                          <NoSignalNote renderedAt={Date.now()} asOf />
                          {/* A device that has not pulled the farm yet says so, on
                          every screen, in place of empty lists (audit A14). */}
                          <FirstSyncGate>{children}</FirstSyncGate>
                        </Refreshable>
                      </main>
                    </div>
                    <BottomTabs />
                  </MoreMenuProvider>
                </ShareProvider>
              </SearchPaletteProvider>
            </SaleJobsProvider>
          </ConfirmProvider>
        </ToastProvider>
      </SyncProvider>
      <PwaShell />
    </div>
  );
}
