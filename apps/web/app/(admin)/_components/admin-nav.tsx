"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Briefcase,
  CaretLeft,
  ChatCircleText,
  Circle,
  Cow,
  GearSix,
  List,
  MapTrifold,
  Monitor,
  NotePencil,
  Plus,
  SunHorizon,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";

import { Logomark } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";

import {
  BAR,
  BUSINESS_HREF,
  KIOSK_HREF,
  LOG_HREF,
  PHONE_TABS,
  SETTINGS_HREF,
  barDestinationFor,
  sectionFor,
} from "@/app/(admin)/_components/nav-groups";
import { logHref } from "@/app/(admin)/admin/log/_components/log-kinds";
import { HiveSlot } from "@/app/(admin)/_components/hive-slot";
import { SyncStatus } from "@/app/(admin)/_components/sync-status";
import { markWentUp, useUpParent } from "@/app/(admin)/_components/back-link";
import { useMoreMenu } from "@/app/(admin)/_components/more-menu";
import { useSearchPalette } from "@/app/(admin)/_components/search-palette";
import { ShareButton } from "@/app/(admin)/_components/share-button";
import { useFarmName } from "@/lib/branding";

export { NAV, isCurrent } from "@/app/(admin)/_components/nav-groups";

/**
 * The admin navigation (spec §7, §8; the look settled 2026-12-11).
 *
 * On a phone this component is the navy bar across the top: the way up or the
 * ranch's mark and name, the sync dot, Ask one tap away, and More. The tabs
 * along the bottom (`BottomTabs`) are Today, Animals, Places and Log. Business
 * and Settings are in More.
 *
 * On a tablet or a laptop it is the rail: Ask, Log, the four rooms (Today,
 * Animals, Places, Business), the wall boards and Settings.
 *
 * Nothing floats over the page, and every page's own Add is in its title row.
 */

/**
 * One Phosphor icon per destination, keyed by href so the data in
 * `nav-groups.ts` stays free of markup. The current one takes the filled
 * weight, so it is told by shape as well as color.
 */
const ICONS: Readonly<Record<string, Icon>> = {
  "/admin": SunHorizon,
  "/admin/animals": Cow,
  "/admin/farm": MapTrifold,
  [BUSINESS_HREF]: Briefcase,
  [LOG_HREF]: NotePencil,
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
  const up = useUpParent();
  // Read here rather than passed down from the layout: the layout is a server
  // component and cannot see the device, so a name saved in Settings would sit
  // there unread until a deploy.
  const name = useFarmName(propertyId, farmName);
  const ask = useSearchPalette();
  const more = useMoreMenu();
  const settingsHere = inSettings(pathname);
  const log = logHref({ from: pathname });
  // Decided after mount, so the server and the first paint both say "Ctrl K".
  const [onMac, setOnMac] = useState(false);
  useEffect(() => setOnMac(/Mac|iPhone|iPad|iPod/.test(navigator.userAgent)), []);

  return (
    <nav aria-label="Admin sections" className="flex h-full flex-col">
      {/*
        One row. On a room's own page the left is the mark and the farm's name.
        Anywhere else it is the way up, "‹ Cattle", on a phone; on a laptop the
        way up stays in the page (`BackLink`), so the bar keeps the name there.
        On a phone the right is the sync dot, Ask, and More: nothing else is on
        the bar, so the page starts higher up the screen.
      */}
      <div className="flex min-h-14 items-center justify-between gap-2 px-density py-1.5 md:pb-3 md:pt-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {/* Inside Hive: Hive's button goes here and Hive drops its own bar
              (Hive's hive-chrome.js, loaded in the root layout). Empty otherwise.
              Mounted after hydration only; see `HiveSlot`. */}
          <HiveSlot />
          {up === undefined ? null : (
            <Link
              href={up.href}
              data-up-link
              onClick={() => markWentUp(up.href)}
              className="-ml-1 flex min-h-target min-w-0 max-w-[12rem] items-center gap-1 rounded-density px-1 font-heading text-lg font-semibold text-ink focus-visible:outline-2 focus-visible:outline-action md:hidden"
            >
              <CaretLeft aria-hidden size={18} weight="bold" className="shrink-0 text-action" />
              <span className="truncate">{up.label}</span>
              <span className="sr-only"> — up</span>
            </Link>
          )}
          <Link
            href="/admin"
            className={`${up === undefined ? "flex" : "hidden md:flex"} min-h-target min-w-0 items-center gap-2 font-heading text-lg font-bold text-ink`}
          >
            <Logomark size="small" decorative />
            {/* On a phone the name is spelled out on Today alone: on a room page it
                was cut to "Flying D…", so the mark stands for it there (audit C1). */}
            <span className={pathname === "/admin" ? "truncate" : "truncate max-md:sr-only"}>
              {name}
            </span>
          </Link>
        </div>
        {/* On a phone the sync state sits in the bar as a dot only: the bar has
            the way-up label to show, and the full state is one tap away. The
            pill is on the rail from tablet width up. */}
        <div className="ml-auto flex shrink-0 items-center gap-1 md:hidden">
          <SyncStatus variant="dot" />
          <button
            type="button"
            onClick={ask.open}
            aria-haspopup="dialog"
            className="flex min-h-target shrink-0 items-center gap-1.5 rounded-density px-3 text-sm font-semibold text-ink shadow-[inset_0_0_0_1.5px_rgb(246_240_228/0.6)] hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            <ChatCircleText aria-hidden size={19} weight="bold" />
            Ask
          </button>
          <button
            type="button"
            onClick={more.open}
            aria-haspopup="dialog"
            aria-label="More: Business, Settings, share"
            className="flex min-h-target min-w-target items-center justify-center rounded-density text-ink hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            <List aria-hidden size={24} weight="bold" />
          </button>
        </div>
      </div>

      <div className="hidden min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-density md:flex">
        <div className="flex flex-col gap-2 px-2">
          <SyncStatus />
          <button
            type="button"
            onClick={ask.open}
            aria-haspopup="dialog"
            className="flex h-10 min-h-target items-center gap-2 rounded-density border border-rule bg-canvas px-3 text-sm text-muted hover:text-ink"
          >
            <ChatCircleText aria-hidden size={18} weight="bold" />
            <span className="flex-1 text-left">Ask or search</span>
            {/* A touch screen has no keys to press, so the hint is left off it. */}
            <kbd className="rounded border border-rule bg-panel px-1.5 text-xs pointer-coarse:hidden">
              {onMac ? "⌘K" : "Ctrl K"}
            </kbd>
          </button>
          <Link
            href={log}
            prefetch
            aria-current={pathname === LOG_HREF ? "page" : undefined}
            className="flex min-h-11 items-center justify-center gap-2 rounded-density bg-action px-3 text-density font-semibold text-action-ink"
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
                // Not Business: it still asks the server for four panels, and a
                // prefetch would run those reads on every screen.
                prefetch={destination.href !== BUSINESS_HREF}
                aria-current={here ? "page" : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-density px-3 text-density ${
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
            hidden on a phone. They open in the kiosk's own screen, which has
            its way back here. */}
        <Link
          href={KIOSK_HREF}
          className="mt-auto flex min-h-11 items-center gap-3 rounded-density px-3 text-density text-ink hover:bg-raised"
        >
          <span className="text-muted">
            <Monitor aria-hidden size={20} />
          </span>
          Kiosks
        </Link>
        <Link
          href={SETTINGS_HREF}
          aria-current={settingsHere ? "page" : undefined}
          className={`flex min-h-11 items-center gap-3 rounded-density px-3 text-density ${
            settingsHere ? "bg-action/10 font-semibold text-ink" : "text-ink hover:bg-raised"
          }`}
        >
          <span className={settingsHere ? "text-action" : "text-muted"}>
            <GearSix aria-hidden size={20} weight={settingsHere ? "fill" : "regular"} />
          </span>
          Settings
        </Link>
        <ShareButton variant="rail" />
      </div>
    </nav>
  );
}

/**
 * Today, Animals, Places, Log along the bottom of a phone (the look settled
 * 2026-12-11).
 *
 * Where a thumb rests, always on screen, one tap from any of the four to any
 * other. On the page's own paper, with the current tab marked by a bar across
 * its top, a filled icon and heavier lettering, so it is told by shape and not
 * by color alone. Hidden from a laptop, which has the rail. The page reserves
 * room for it (see the admin layout) so the last row of a list is never under
 * the bar.
 */
export function BottomTabs() {
  const pathname = usePathname();
  const current = barDestinationFor(pathname);

  return (
    <nav
      aria-label="Main"
      // globals.css reads this to tell the toast stack how tall the bar is.
      data-bottom-tabs
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-rule bg-panel pb-[var(--safe-bottom)] md:hidden"
    >
      {PHONE_TABS.map((tab) => {
        const isLog = tab.href === LOG_HREF;
        const here = isLog ? pathname === LOG_HREF : current?.href === tab.href;
        return (
          <Link
            key={tab.href}
            // Log remembers the page it was opened from, to close back to.
            href={isLog ? logHref({ from: pathname }) : tab.href}
            prefetch
            aria-current={here ? "page" : undefined}
            className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-action ${
              here
                ? "font-bold text-action shadow-[inset_0_3px_0_var(--gf-action)]"
                : "font-medium text-muted"
            }`}
          >
            <NavIcon href={tab.href} size={22} current={here} />
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
