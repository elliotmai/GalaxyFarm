"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Barn,
  Briefcase,
  Circle,
  Cow,
  GearSix,
  MagnifyingGlass,
  Monitor,
  Plus,
  SunHorizon,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";

import { Logomark } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";

import {
  BAR,
  KIOSK_HREF,
  LOG_HREF,
  SETTINGS_HREF,
  barDestinationFor,
  sectionFor,
} from "@/app/(admin)/_components/nav-groups";
import { logHref } from "@/app/(admin)/admin/log/_components/log-kinds";
import { SyncStatus } from "@/app/(admin)/_components/sync-status";
import { useSearchPalette } from "@/app/(admin)/_components/search-palette";
import { ShareButton } from "@/app/(admin)/_components/share-button";
import { useFarmName } from "@/lib/branding";

export { NAV, isCurrent } from "@/app/(admin)/_components/nav-groups";

/**
 * The admin navigation (spec §7, §8; Eli, 2026-12-01).
 *
 * Four rooms that never change: Today, Animals, Farm, Business. On a phone
 * they are the tab bar along the bottom (`BottomTabs`), and this component is
 * the top bar: the ranch's mark and name, the gear for Settings, and a row
 * with search and Log. On a laptop it is the rail: the same four, with search,
 * Log and the gear.
 *
 * Nothing floats over the page. Log sits beside search rather than as a raised
 * button over the bar, and every page's own Add is in its title row.
 */

/**
 * One Phosphor icon per room, keyed by href so the data in `nav-groups.ts`
 * stays free of markup. The current tab takes the filled weight, so it is told
 * by shape as well as color.
 */
const ICONS: Readonly<Record<string, Icon>> = {
  "/admin": SunHorizon,
  "/admin/animals": Cow,
  "/admin/farm": Barn,
  "/admin/business": Briefcase,
};

export function NavIcon({
  href,
  size = 20,
  current = false,
}: {
  readonly href: string;
  readonly size?: number;
  readonly current?: boolean;
}) {
  const Glyph = ICONS[href] ?? Circle;
  return (
    <Glyph aria-hidden size={size} weight={current ? "fill" : "regular"} className="shrink-0" />
  );
}

/** The gear's own pages: Settings and its tabs. They light no room. */
function inSettings(pathname: string): boolean {
  return sectionFor(pathname)?.href === SETTINGS_HREF;
}

export function AdminNav({
  propertyId,
  farmName,
}: {
  readonly propertyId: Ulid;
  /** What the server rendered. Stands until the device answers with a name. */
  readonly farmName: string;
}) {
  const pathname = usePathname();
  const current = barDestinationFor(pathname);
  // Read here rather than passed down from the layout: the layout is a server
  // component and cannot see the device, so a name saved in Settings would sit
  // there unread until a deploy.
  const name = useFarmName(propertyId, farmName);
  const search = useSearchPalette();
  const settingsHere = inSettings(pathname);
  const log = logHref({ from: pathname });

  return (
    <nav aria-label="Admin sections" className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 px-density pt-3 pb-2 md:pb-3">
        <div className="flex min-w-0 items-center gap-2">
          {/* Inside Hive: Hive's button goes here and Hive drops its own bar
              (Hive's hive-chrome.js, loaded in the root layout). Empty otherwise. */}
          <span data-hive-slot className="empty:hidden" />
          <Link href="/admin" className="flex min-w-0 items-center gap-2 font-semibold text-ink">
            <Logomark size="small" decorative />
            <span className="truncate">{name}</span>
          </Link>
        </div>
        {/* On a phone the sync state sits in the bar: a quiet dot when all is
            well, the pill when it has something to say. */}
        <div className="flex shrink-0 items-center gap-1 md:hidden">
          <SyncStatus quiet />
          <ShareButton variant="bar" />
          <Link
            href={SETTINGS_HREF}
            aria-label="Settings"
            aria-current={settingsHere ? "page" : undefined}
            className="flex min-h-target min-w-target items-center justify-center rounded-full text-ink hover:bg-raised"
          >
            <GearSix aria-hidden size={22} weight={settingsHere ? "fill" : "regular"} />
          </Link>
        </div>
      </div>

      {/* The phone's second row: search, then Log beside it. */}
      <div className="flex items-center gap-2 px-density pb-3 md:hidden">
        <button
          type="button"
          onClick={search.open}
          className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-density border border-rule bg-canvas px-3 text-sm text-muted"
        >
          <MagnifyingGlass aria-hidden size={18} weight="bold" />
          <span className="truncate">Search animals, people, pages</span>
        </button>
        <Link
          href={log}
          prefetch
          aria-current={pathname === LOG_HREF ? "page" : undefined}
          className="flex h-11 shrink-0 items-center gap-1.5 rounded-density bg-action px-4 text-sm font-semibold text-action-ink"
        >
          <Plus aria-hidden size={18} weight="bold" />
          Log
        </Link>
      </div>

      <div className="hidden min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-density md:flex">
        <div className="flex flex-col gap-2 px-2">
          <SyncStatus />
          <button
            type="button"
            onClick={search.open}
            className="flex h-10 items-center gap-2 rounded-density border border-rule bg-canvas px-3 text-sm text-muted hover:text-ink"
          >
            <MagnifyingGlass aria-hidden size={18} weight="bold" />
            <span className="flex-1 text-left">Search</span>
            <kbd className="rounded border border-rule bg-panel px-1.5 text-xs">⌘K</kbd>
          </button>
          <ShareButton variant="rail" />
          <Link
            href={log}
            prefetch
            aria-current={pathname === LOG_HREF ? "page" : undefined}
            className="flex min-h-target items-center justify-center gap-2 rounded-density bg-action px-3 text-density font-semibold text-action-ink"
          >
            <Plus aria-hidden size={18} weight="bold" />
            Log
          </Link>
        </div>

        <div className="mt-2 flex flex-col gap-1">
          {BAR.map((destination) => {
            const here = current?.href === destination.href;
            return (
              <Link
                key={destination.href}
                href={destination.href}
                // See `next.config.ts`: four rooms is a small set to fetch whole.
                prefetch
                aria-current={here ? "page" : undefined}
                className={`flex min-h-target items-center gap-3 rounded-density px-3 text-density ${
                  here ? "bg-action/10 font-semibold text-ink" : "text-ink hover:bg-raised"
                }`}
              >
                <span className={here ? "text-action" : "text-muted"}>
                  <NavIcon href={destination.href} current={here} />
                </span>
                {destination.label}
              </Link>
            );
          })}
        </div>

        {/* The wall boards, for a tablet or laptop only: this whole column is
            hidden on a phone, whose bar stays the four rooms. They open in the
            kiosk's own screen, which has its way back here. */}
        <Link
          href={KIOSK_HREF}
          className="mt-auto flex min-h-target items-center gap-3 rounded-density px-3 text-density text-ink hover:bg-raised"
        >
          <span className="text-muted">
            <Monitor aria-hidden size={20} />
          </span>
          Kiosks
        </Link>
        <Link
          href={SETTINGS_HREF}
          aria-current={settingsHere ? "page" : undefined}
          className={`flex min-h-target items-center gap-3 rounded-density px-3 text-density ${
            settingsHere ? "bg-action/10 font-semibold text-ink" : "text-ink hover:bg-raised"
          }`}
        >
          <span className={settingsHere ? "text-action" : "text-muted"}>
            <GearSix aria-hidden size={20} weight={settingsHere ? "fill" : "regular"} />
          </span>
          Settings
        </Link>
      </div>
    </nav>
  );
}

/**
 * Today, Animals, Farm, Business along the bottom of a phone.
 *
 * Where a thumb rests, always on screen, one tap from any room to any other.
 * Hidden from a laptop, which has the rail. The page reserves room for it (see
 * the admin layout) so the last row of a list is never under the bar.
 */
export function BottomTabs() {
  const pathname = usePathname();
  const current = barDestinationFor(pathname);

  return (
    <nav
      aria-label="Main"
      data-theme="flying-iron"
      className="fixed inset-x-0 bottom-0 z-30 flex items-stretch border-t border-rule bg-panel px-1 pb-[var(--safe-bottom)] md:hidden"
    >
      {BAR.map((destination) => {
        const here = current?.href === destination.href;
        return (
          <Link
            key={destination.href}
            href={destination.href}
            prefetch
            aria-current={here ? "page" : undefined}
            className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${
              here ? "font-semibold text-action" : "font-medium text-muted"
            }`}
          >
            {/* The current tab sits in a tinted pill as well as taking the
                action ink, so it is told by shape and not by color alone. */}
            <span
              className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${
                here ? "bg-action/20" : ""
              }`}
            >
              <NavIcon href={destination.href} size={22} current={here} />
            </span>
            {destination.label}
          </Link>
        );
      })}
    </nav>
  );
}
