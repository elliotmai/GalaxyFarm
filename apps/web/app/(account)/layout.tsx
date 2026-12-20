import Link from "next/link";

import { FALLBACK_FARM_NAME } from "@galaxy-farm/core";
import { ConfirmProvider, Logomark, ToastProvider } from "@galaxy-farm/ui";

import { AccountNav } from "@/app/(account)/_components/account-nav";
import { SurfaceUp } from "@/app/(account)/_components/surface-up";
import { OpenSnapshotBoot, OpenSnapshotKeeper } from "@/app/_components/open-snapshot";
import { PwaShell } from "@/app/_components/pwa-shell";
import { RefreshOnOpen } from "@/app/_components/refresh-on-open";
import { currentActor } from "@/lib/auth";
import { snapshotScope } from "@/lib/open-snapshot";
import { SignOutButton } from "@/app/_components/sign-out-button";

/**
 * account surface. Daylight, fixed — not `flying-auto` (spec §8 v0.9).
 *
 * Night is a working mode for people doing chores in the dark, and a customer
 * reading an invoice or a pedigree is not doing chores. This surface is also
 * the one that gets printed and shown to a buyer, where the brand's daylight
 * look is the point.
 *
 * The shell is the public site's: the same white header with the mark and the
 * farm's name, so a customer who signed in from the landing page is plainly
 * still at the same farm — with the portal's own pages as tabs under it, and
 * one `main` for the page.
 */
export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  // A BrandingConfig value (§5.1), never a literal.
  const farmName = process.env["NEXT_PUBLIC_FARM_NAME"] ?? FALLBACK_FARM_NAME;
  const actor = await currentActor();
  const snapshot = actor === undefined ? undefined : snapshotScope("account", actor.id);

  return (
    <div
      data-surface="account"
      data-theme="flying-day"
      className="flex min-h-screen supports-[height:100dvh]:min-h-[100dvh] flex-col"
    >
      {/* First thing a keyboard reaches: past the header, straight to the page. */}
      <a
        href="#main"
        className="sr-only z-50 rounded-density bg-panel px-4 py-3 font-semibold text-action focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Skip to the page
      </a>
      {snapshot === undefined ? null : <OpenSnapshotBoot scope={snapshot} />}
      <header data-theme="flying-iron" className="border-b border-rule bg-panel">
        <div className="mx-auto flex w-full max-w-5xl flex-col px-4 sm:px-6">
          <div className="flex items-center justify-between gap-3 pt-2">
            <Link href="/account" className="flex min-h-target min-w-0 items-center gap-2.5">
              <Logomark size="small" decorative />
              <span className="truncate font-heading text-lg font-semibold text-ink">
                {farmName}
              </span>
            </Link>
            <SignOutButton />
          </div>
          <AccountNav />
        </div>
      </header>
      {/* The portal's buttons confirm and toast like the farm's screens do. */}
      <ToastProvider>
        <ConfirmProvider>
          <main
            id="main"
            tabIndex={-1}
            className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6"
          >
            <SurfaceUp />
            {children}
          </main>
        </ConfirmProvider>
      </ToastProvider>
      {/* Opens from the copy on the device (app/sw.ts), so the server-drawn
          parts are asked for again on open and on coming back. */}
      <RefreshOnOpen />
      {snapshot === undefined ? null : <OpenSnapshotKeeper surface="account" scope={snapshot} />}
      <PwaShell />
    </div>
  );
}
