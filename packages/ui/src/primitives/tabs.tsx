"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";

import { SEGMENT_TRACK_CLASS, segmentClass } from "./button-styles.js";
import { readHashValue, setHashValue, useHashSnapshot } from "./hash-state.js";

/**
 * Tabs (spec §8).
 *
 * Keyboard behavior follows the WAI-ARIA tabs pattern: one stop in the tab
 * order for the whole strip, arrows to move between tabs, Home and End to
 * jump. Tabs that are each individually tabbable turn an eleven-tab animal
 * profile into eleven presses to reach the panel.
 *
 * Drawn as a segmented control, not an underline. These swap a panel in
 * place, and the underline belongs to the section strip, which goes to
 * another page; with both underlined, a page like Supplies had two identical
 * rows that did different things. See `SEGMENT_TRACK_CLASS`.
 *
 * **The open tab lives in the URL hash** (`#breeding`). Selecting a tab writes
 * the hash with `replaceState`, so tabs never fill the Back stack; the hash
 * is read after mount, so the first render is always the default tab. The
 * default tab writes nothing. A strip that shares a page with another strip
 * passes a `hashKey`, and its part reads `hashKey=tab` (see `hash-state.ts`).
 * `syncHash={false}` keeps a strip out of the URL, for one inside a modal or
 * a repeated row.
 *
 * A legacy `?tab=` link still opens its tab, read once on arrival and only
 * when the hash names no tab of its own.
 */

export interface TabDefinition {
  readonly id: string;
  readonly label: string;
  /**
   * A count beside the label — open jobs, people, paired screens — or a short
   * marker like `!` for when the number could not be read.
   *
   * **The strip draws the chrome, and that is the point.** Handed straight
   * into the button, as this used to be, a bare number lands in the label's
   * own size and weight with nothing but a gap in front of it, and stops
   * reading as a count at all: "People 5" and "Notifications 2" read as tabs
   * somebody named badly, and get asked about as names. Wrapping it here is
   * what makes that unsayable — there is no way to pass a count and have it
   * come out welded to the name.
   */
  readonly adornment?: ReactNode;
}

export interface TabsProps {
  readonly tabs: readonly TabDefinition[];
  readonly children: (activeId: string) => ReactNode;
  readonly defaultTab?: string;
  /** Lift the state out when the URL owns which tab is open. */
  readonly activeTab?: string;
  readonly onTabChange?: (id: string) => void;
  readonly label: string;
  /**
   * Names this strip in the hash when a page has more than one. Without it
   * the strip owns the bare part (`#breeding`); with it, `hashKey=breeding`.
   */
  readonly hashKey?: string;
  /** `false` keeps this strip out of the URL. Defaults to `true`. */
  readonly syncHash?: boolean;
}

export function Tabs({
  tabs,
  children,
  defaultTab,
  activeTab,
  onTabChange,
  label,
  hashKey,
  syncHash = true,
}: TabsProps) {
  const baseId = useId();
  const [internal, setInternal] = useState(defaultTab ?? tabs[0]?.id ?? "");
  const isControlled = activeTab !== undefined;
  const active = isControlled ? activeTab : internal;
  const refs = useRef(new Map<string, HTMLButtonElement>());

  const tabIds = tabs.map((tab) => tab.id);
  const fallbackId = defaultTab ?? tabs[0]?.id ?? "";
  // The hash names this strip's tab only when it is one of ours; anything else
  // in the hash is somebody else's and is left alone.
  const hash = useHashSnapshot();
  const raw = syncHash ? readHashValue(hash, hashKey) : undefined;
  const hashed = raw !== undefined && tabIds.includes(raw) ? raw : undefined;

  // Every change of tab, whether from a tap, the keyboard, the hash or Back,
  // goes through here so a strip whose parent holds the state follows too.
  const apply = (id: string) => {
    if (!isControlled) setInternal(id);
    onTabChange?.(id);
  };

  const select = (id: string) => {
    apply(id);
    if (syncHash) setHashValue(hashKey, id === fallbackId ? undefined : id, tabIds);
  };

  // The latest tab and handler, for the hash effect below, which runs only
  // when the hash itself changes.
  const latest = useRef({ active, apply });
  useEffect(() => {
    latest.current = { active, apply };
  });

  // The hash drives the tab: on mount (a link or a refresh), on a manual edit,
  // and on Back/Forward. A hash that is cleared returns the strip to its default.
  const previous = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!syncHash) return;
    const before = previous.current;
    previous.current = hashed;
    if (hashed !== undefined) {
      if (hashed !== latest.current.active) latest.current.apply(hashed);
    } else if (before !== undefined) {
      latest.current.apply(fallbackId);
    }
    // `fallbackId` is derived from the props above; the hash is the trigger.
  }, [hashed, syncHash]);

  // The open tab is always on screen: a strip wider than a phone scrolls it
  // into view rather than leaving "you are here" past the edge. The strip
  // scrolls, never the page.
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const track = strip.current;
    const tab = refs.current.get(active);
    if (track == null || tab == null) return;
    const left = tab.offsetLeft - track.offsetLeft;
    const right = left + tab.offsetWidth;
    if (left < track.scrollLeft) track.scrollLeft = Math.max(0, left - 8);
    else if (right > track.scrollLeft + track.clientWidth) {
      track.scrollLeft = right - track.clientWidth + 8;
    }
  }, [active]);

  // Once, on arrival: the tab a legacy `?tab=` link names, if the hash does not
  // name one. Read straight from the address, and not written back to it.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current || typeof window === "undefined") return;
    arrived.current = true;
    if (syncHash && readHashValue(window.location.hash, hashKey) !== undefined) return;
    const wanted = new URLSearchParams(window.location.search)
      .getAll("tab")
      .find((id) => tabs.some((tab) => tab.id === id));
    if (wanted !== undefined && wanted !== active) apply(wanted);
    // Runs once, on arrival, by design.
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.findIndex((tab) => tab.id === active);
    if (index === -1) return;

    const move = (to: number) => {
      const next = tabs[(to + tabs.length) % tabs.length];
      if (next === undefined) return;
      event.preventDefault();
      select(next.id);
      // Focus follows selection, which is what the pattern specifies for
      // automatic tabs and what makes arrowing through them feel direct.
      refs.current.get(next.id)?.focus();
    };

    if (event.key === "ArrowRight") move(index + 1);
    else if (event.key === "ArrowLeft") move(index - 1);
    else if (event.key === "Home") move(0);
    else if (event.key === "End") move(tabs.length - 1);
  };

  return (
    <div>
      <div
        ref={strip}
        role="tablist"
        aria-label={label}
        onKeyDown={onKeyDown}
        className={SEGMENT_TRACK_CLASS}
      >
        {tabs.map((tab) => {
          const selected = tab.id === active;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                // crud-guard: allow-unconfirmed — a ref map of DOM nodes, nothing persisted
                if (node === null) refs.current.delete(tab.id);
                else refs.current.set(tab.id, node);
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${tab.id}`}
              aria-selected={selected}
              data-tab-id={tab.id}
              aria-controls={`${baseId}-panel-${tab.id}`}
              // One stop for the strip: the selected tab is the only one in
              // the tab order, and the arrows do the rest.
              tabIndex={selected ? 0 : -1}
              onClick={() => select(tab.id)}
              className={`${segmentClass(selected)} min-w-target sm:min-w-0`}
            >
              {tab.label}
              {tab.adornment === undefined ? null : (
                <span
                  className={[
                    "gf-numeric inline-flex min-w-[1.5em] items-center justify-center",
                    "rounded-full px-1.5 text-xs leading-5",
                    selected ? "bg-action/10 text-action" : "bg-panel text-muted",
                  ].join(" ")}
                >
                  {tab.adornment}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`${baseId}-panel-${active}`}
        aria-labelledby={`${baseId}-tab-${active}`}
        // Focusable so a keyboard user landing here from the strip has
        // somewhere to be, per the pattern's note on panels without controls.
        tabIndex={0}
        className="pt-density"
      >
        {children(active)}
      </div>
    </div>
  );
}
