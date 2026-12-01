"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Barn,
  Briefcase,
  Circle,
  Cow,
  DotsThreeOutline,
  HouseLine,
  MagnifyingGlass,
  Plus,
  SunHorizon,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";

import { Logomark } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";

import { BAR, LOG_HREF, barDestinationFor } from "@/app/(admin)/_components/nav-groups";
import { logHref } from "@/app/(admin)/admin/log/_components/log-kinds";
import { markMove } from "@/app/(admin)/_components/back-link";
import { SyncStatus } from "@/app/(admin)/_components/sync-status";
import { useSearchPalette } from "@/app/(admin)/_components/search-palette";
import { ShareButton } from "@/app/(admin)/_components/share-button";
import { useFarmName } from "@/lib/branding";

export { NAV, isCurrent } from "@/app/(admin)/_components/nav-groups";

/**
 * The admin navigation (spec §7, §8 v1.7).
 *
 * Four places — Today, Animals, Farm, More — and Log between them. On a phone
 * they are a tab bar along the bottom (`BottomTabs`), where a thumb already
 * is, with Log as the raised button in the middle; this component is then
 * only the top bar: the farm, the sync state when it has something to say,
 * and search. On a laptop it is the rail: the same four, Log as the primary
 * button above them, and search with its ⌘K.
 *
 * There is no Menu and no utility rail any more. Everything that lived there
 * is on the More page, which is one tap from anywhere rather than a drawer
 * over the page.
 */

/**
 * One Phosphor icon per destination, keyed by href so the data in
 * `nav-groups.ts` stays free of markup. The current tab takes the filled
 * weight, so it is told by shape as well as colour.
 */
const ICONS: Readonly<Record<string, Icon>> = {
  "/admin": SunHorizon,
  "/admin/animals": Cow,
  "/admin/feed": Barn,
  "/admin/home": HouseLine,
  "/admin/znt": Briefcase,
  "/admin/more": DotsThreeOutline,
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

function PlusIcon({ size }: { readonly size: number }) {
  return <Plus aria-hidden size={size} weight="bold" />;
}

function SearchIcon() {
  return <MagnifyingGlass aria-hidden size={18} weight="bold" />;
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

  return (
    <nav aria-label="Admin sections" className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-rule px-density py-3 md:border-b-0">
        <Link href="/admin" className="flex min-w-0 items-center gap-2 text-ink">
          <Logomark size="small" decorative />
          <span className="truncate">{name}</span>
        </Link>
        {/* On a phone the sync state sits in the bar, beside search: a quiet
            green dot when all is well — "Up to date" on every screen is a line
            nobody reads — and the pill when it has something to say. Either
            one opens the details. */}
        <div className="flex shrink-0 items-center gap-1 md:hidden">
          <SyncStatus quiet />
          <ShareButton variant="bar" />
          <button
            type="button"
            onClick={search.open}
            aria-label="Search"
            className="flex min-h-target min-w-target items-center justify-center rounded-full border border-rule bg-panel text-ink"
          >
            <SearchIcon />
          </button>
        </div>
      </div>

      <div className="hidden min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-density md:flex">
        <div className="flex flex-col gap-2 px-2">
          <SyncStatus />
          <button
            type="button"
            onClick={search.open}
            className="flex h-10 items-center gap-2 rounded-density border border-rule bg-canvas px-3 text-sm text-muted hover:text-ink"
          >
            <SearchIcon />
            <span className="flex-1 text-left">Search</span>
            <kbd className="rounded border border-rule bg-panel px-1.5 text-xs">⌘K</kbd>
          </button>
          <ShareButton variant="rail" />
          <Link
            href={logHref({ from: pathname })}
            prefetch
            aria-current={pathname === LOG_HREF ? "page" : undefined}
            className="flex min-h-target items-center justify-center gap-2 rounded-density bg-action px-3 text-density font-semibold text-action-ink"
          >
            <PlusIcon size={18} />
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
                // A tab change is a fresh start: no Back into the place left.
                onClick={() => markMove("tab")}
                // See `next.config.ts`. Next's default stops a dynamic route's
                // prefetch at the loading boundary, so the skeleton arrives
                // early and the page itself is still a round trip away when it
                // is clicked. Four destinations is a small set to fetch whole.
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
      </div>
    </nav>
  );
}

/**
 * Today, Animals, Log, Farm, More along the bottom of a phone.
 *
 * Where a thumb rests, always on screen, one tap from anywhere to anywhere.
 * Log is the raised button in the middle because it is the thing done from
 * every screen. Hidden from a laptop, which has the rail. The page reserves
 * room for it (see the admin layout) so the last row of a list is never under
 * the bar.
 */
export function BottomTabs() {
  const pathname = usePathname();
  const current = barDestinationFor(pathname);
  const tab = (destination: (typeof BAR)[number]) => {
    const here = current?.href === destination.href;
    return (
      <Link
        key={destination.href}
        href={destination.href}
        // A tab change is a fresh start: no Back into the place left.
        onClick={() => markMove("tab")}
        prefetch
        aria-current={here ? "page" : undefined}
        className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${
          here ? "font-semibold text-action" : "font-medium text-muted"
        }`}
      >
        {/* The current tab sits in a tinted pill as well as taking the
            action ink, so it is told by shape and not by colour alone. */}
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
  };

  return (
    <nav
      aria-label="Main"
      data-theme="flying-iron"
      className="fixed inset-x-0 bottom-0 z-30 flex items-end border-t border-rule bg-panel px-1 pb-[var(--safe-bottom)] md:hidden"
    >
      {BAR.slice(0, 2).map(tab)}
      <Link
        href={logHref({ from: pathname })}
        prefetch
        aria-label="Log something"
        aria-current={pathname === LOG_HREF ? "page" : undefined}
        className="flex min-h-14 flex-1 flex-col items-center justify-end gap-0.5 pb-1 text-[11px] font-semibold text-action"
      >
        <span className="-mt-7 flex h-14 w-14 items-center justify-center rounded-full bg-action text-action-ink shadow-float ring-4 ring-panel">
          <PlusIcon size={26} />
        </span>
        Log
      </Link>
      {BAR.slice(2).map(tab)}
    </nav>
  );
}
