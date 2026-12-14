"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useScrollFade } from "@galaxy-farm/ui";

import {
  BUSINESS_TABS,
  SUB_SECTIONS,
  VIEW_GROUPS,
  businessTabFor,
  sectionFor,
} from "@/app/(admin)/_components/nav-groups";
import type { NavItem } from "@/app/(admin)/_components/nav-groups";

/**
 * A section's own tabs (spec §8; Eli, 2026-12-01).
 *
 * One row: the tabs of the section you are in — Cattle's Herd, Breeding,
 * Health, Feed, Sales; Feed & supplies' Feed and Supplies. Never a row of its
 * siblings above it: the room's page of cards is how you go sideways, and the
 * Up link above this strip is how you get back to it. Where a tab holds more
 * than one view (Cattle › Breeding: Plan matings, Calving…), those are pills
 * under it, so the two levels never look alike.
 *
 * The same on a phone and a laptop. It scrolls sideways rather than wrapping,
 * and scrolls its current tab into view.
 *
 * Rendered in the layout rather than by each screen, so a page cannot forget
 * it, and so it survives navigation without remounting.
 */

function Strip({
  items,
  current,
  label,
  quiet = false,
}: {
  readonly items: readonly NavItem[];
  /** Which item to mark, resolved by the caller. */
  readonly current: string | undefined;
  readonly label: string;
  /** The second level: pills under the underline, never a second underline. */
  readonly quiet?: boolean;
}) {
  // The shared hook fades the strip and scrolls its current link into view.
  const fade = useScrollFade<HTMLDivElement>();
  return (
    <div
      ref={fade.ref}
      style={fade.style}
      // A `nav` rather than a tablist: these are links to routes, not panels
      // swapped in place.
      aria-label={label}
      className={`flex gap-1 overflow-x-auto ${
        quiet ? "" : "border-b border-rule"
      } [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}
      role="navigation"
    >
      {items.map((item) => {
        const here = item.href === current;
        return (
          <Link
            key={item.href}
            href={item.href}
            // Whole, not just as far as the loading boundary — see
            // `next.config.ts`. A tab strip is the fastest-clicked thing in the app.
            prefetch
            aria-current={here ? "page" : undefined}
            className={
              quiet
                ? `flex min-h-[44px] shrink-0 items-center rounded-full px-3 text-sm ${
                    here ? "bg-action/10 font-semibold text-action" : "text-muted hover:text-ink"
                  }`
                : `flex min-h-[44px] shrink-0 items-center border-b-2 px-3 text-density ${
                    here
                      ? "border-action font-semibold text-ink"
                      : "border-transparent text-muted hover:text-ink"
                  }`
            }
          >
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}

/** Pages that are a list of their section's doors. */
const DOOR_PAGES: ReadonlySet<string> = new Set(["/admin/settings"]);

function SectionTabs({ under = false }: { readonly under?: boolean }) {
  const pathname = usePathname();
  const section = sectionFor(pathname);
  if (section === undefined) return null;

  const subs = SUB_SECTIONS[section.href];
  if (subs === undefined) return null;

  // A record's own page — an animal, a machine — draws no tabs: it is reached
  // from a list and has the Up link back to it.
  const groups = VIEW_GROUPS[section.href];
  const view = subs.find((sub) => sub.href === pathname);
  if (view === undefined) return null;
  // The breeding group is worked standing in a pen: its header links to the
  // log, so the two-tab row is not spent above the tags (audit B2).
  if (pathname === "/admin/cattle/group") return null;
  // A landing page whose body is the same doors keeps the doors and draws no
  // strip of them (audit C10). Its pages still show the strip.
  if (DOOR_PAGES.has(pathname)) return null;

  if (groups === undefined) {
    return (
      <div data-section-strip className="mb-density">
        <Strip items={subs} current={view.href} label={`${section.label} tabs`} quiet={under} />
      </div>
    );
  }

  // Grouped views: the groups as the tabs, then the chosen group's own views.
  const group = groups.find((candidate) => candidate.views.some((v) => v.href === pathname));
  return (
    <div data-section-strip className="mb-density flex flex-col gap-2">
      <Strip
        items={groups.map((candidate) => ({
          href: candidate.views[0]?.href ?? "",
          label: candidate.label,
        }))}
        current={group?.views[0]?.href}
        label={`${section.label} tabs`}
      />
      {group === undefined || group.views.length < 2 ? null : (
        <Strip items={group.views} current={view.href} label={`${group.label} views`} quiet />
      )}
    </div>
  );
}

/**
 * Business pages carry the room's four tabs above their own (Eli, 2026-12-05).
 * Under them a section's own tabs are pills, so the two rows never look alike:
 * one way of drawing each level, across the app (audit, 2026-12-14).
 */
export function SectionStrip() {
  const pathname = usePathname();
  const tab = businessTabFor(pathname);
  return (
    <>
      {tab === undefined ? null : (
        <div data-business-tabs className="mb-density">
          <Strip items={BUSINESS_TABS} current={tab.href} label="Business tabs" />
        </div>
      )}
      <SectionTabs under={tab !== undefined} />
    </>
  );
}
