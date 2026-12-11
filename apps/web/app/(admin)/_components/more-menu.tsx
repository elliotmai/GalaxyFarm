"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Briefcase, CaretRight, GearSix } from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";

import { Modal } from "@galaxy-farm/ui";

import { BUSINESS_HREF, BUSINESS_TABS, SETTINGS_HREF } from "@/app/(admin)/_components/nav-groups";
import { ShareButton } from "@/app/(admin)/_components/share-button";

/**
 * The More menu on a phone's navy bar (the look settled 2026-12-11).
 *
 * The four tabs along the bottom are Today, Animals, Places and Log, so the
 * things that are not one of those sit here, one tap from the bar: Business
 * and its four sections, Settings, and sharing the screen. A sheet over the
 * page, not a page of its own, so closing it leaves you where you were.
 *
 * Held in a provider at the layout, like the search palette: the sheet is
 * drawn outside the navy bar, on the page's own paper.
 */

interface MoreControls {
  readonly open: () => void;
}

const MoreContext = createContext<MoreControls>({ open: () => {} });

export const useMoreMenu = (): MoreControls => useContext(MoreContext);

export function MoreMenuProvider({ children }: { readonly children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const controls = useMemo(() => ({ open: () => setOpen(true) }), []);
  // The phone's own Back changes the page under the sheet: it closes with it.
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  return (
    <MoreContext.Provider value={controls}>
      {children}
      {isOpen ? <MoreMenu onClose={() => setOpen(false)} /> : null}
    </MoreContext.Provider>
  );
}

function Row({
  href,
  label,
  hint,
  icon: Glyph,
  here,
  onPick,
}: {
  readonly href: string;
  readonly label: string;
  readonly hint?: string;
  readonly icon?: Icon;
  readonly here: boolean;
  readonly onPick: () => void;
}) {
  return (
    <li>
      <Link
        href={href}
        onClick={onPick}
        aria-current={here ? "page" : undefined}
        className={`flex min-h-14 items-center gap-3 px-3 py-2 hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-action ${
          here ? "shadow-[inset_3px_0_0_var(--gf-action)]" : ""
        }`}
      >
        {Glyph === undefined ? (
          <span aria-hidden className="w-[22px] shrink-0" />
        ) : (
          <Glyph
            aria-hidden
            size={22}
            weight={here ? "fill" : "regular"}
            className="shrink-0 text-action"
          />
        )}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={`text-density text-ink ${here ? "font-bold" : "font-semibold"}`}>
            {label}
          </span>
          {hint === undefined ? null : <span className="text-sm text-muted">{hint}</span>}
        </span>
        <CaretRight aria-hidden size={16} className="shrink-0 text-muted" />
      </Link>
    </li>
  );
}

function MoreMenu({ onClose }: { readonly onClose: () => void }) {
  const pathname = usePathname();
  const list =
    "flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule";

  return (
    <Modal title="More" onClose={onClose}>
      <nav aria-label="More" className="flex flex-col gap-density">
        <ul className={list}>
          <Row
            href={BUSINESS_HREF}
            label="Business"
            hint="Work done for other people"
            icon={Briefcase}
            here={pathname === BUSINESS_HREF}
            onPick={onClose}
          />
          {BUSINESS_TABS.map((tab) => (
            <Row
              key={tab.href}
              href={tab.href}
              label={tab.label}
              hint={tab.hint}
              here={pathname === tab.href}
              onPick={onClose}
            />
          ))}
        </ul>
        <ul className={list}>
          <Row
            href={SETTINGS_HREF}
            label="Settings"
            hint="The farm, people, devices, the sitter"
            icon={GearSix}
            here={pathname === SETTINGS_HREF}
            onPick={onClose}
          />
        </ul>
        <ShareButton variant="rail" />
      </nav>
    </Modal>
  );
}
