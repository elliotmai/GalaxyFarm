import Link from "next/link";
import {
  Circle,
  CurrencyDollar,
  Grains,
  Plant,
  PottedPlant,
  Tractor,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";

import { PageBody, PageHeader } from "@galaxy-farm/ui";

import { NAV } from "@/app/(admin)/_components/nav-groups";

export const metadata = { title: "Farm" };

/**
 * The Farm room (spec §7; Eli, 2026-12-01): the land and what the place runs
 * on, one card each. A hay field, a second garden or a new barn joins as a
 * card here, never as a new tab.
 *
 * Drawn from the Farm room in `nav-groups.ts`, so the cards and the nav cannot
 * drift apart.
 */

const HINTS: Readonly<Record<string, string>> = {
  "/admin/pastures": "Who is in each pen, water, and what was seeded. The map is one tap in.",
  "/admin/feed": "What is on hand, how long it lasts, what each pen is fed, and the shelf.",
  "/admin/equipment": "Tractors and trailers, service by hours or by date.",
  "/admin/garden/plantings": "What is planted, what to grow, and the harvest.",
  "/admin/reports": "What the place spent and sold, by month and by year.",
};

const ICONS: Readonly<Record<string, Icon>> = {
  "/admin/pastures": Plant,
  "/admin/feed": Grains,
  "/admin/equipment": Tractor,
  "/admin/garden/plantings": PottedPlant,
  "/admin/reports": CurrencyDollar,
};

export default function FarmPage() {
  const sections = NAV.find((room) => room.href === "/admin/farm")?.sections ?? [];

  return (
    <PageBody>
      <PageHeader title="Farm" />
      <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {sections.map((section) => {
          const Glyph = ICONS[section.href] ?? Circle;
          return (
            <li key={section.href} className="flex">
              <Link
                href={section.href}
                prefetch
                className="flex w-full items-center gap-3.5 rounded-density border border-rule bg-panel p-3.5 shadow-card transition-[transform,box-shadow] duration-150 ease-out hover:-translate-y-0.5 hover:shadow-float focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action active:scale-[0.98]"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-density bg-raised text-action">
                  <Glyph aria-hidden size={26} weight="duotone" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-heading text-lg font-semibold leading-tight text-ink">
                    {section.label}
                  </span>
                  {HINTS[section.href] === undefined ? null : (
                    <span className="text-sm leading-snug text-muted">{HINTS[section.href]}</span>
                  )}
                </span>
                <span aria-hidden className="text-muted">
                  ›
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </PageBody>
  );
}
