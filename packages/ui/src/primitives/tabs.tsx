"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, ReactNode, RefObject } from "react";
import { CaretDown, CaretUp } from "@phosphor-icons/react/dist/ssr";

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
  /**
   * Write the chosen tab even when it is the default. Use it when the default
   * depends on the data (a run sheet that opens on Heats only while a cow
   * needs breeding): the same empty hash would then mean a different tab on
   * the next visit, so the choice has to be in the address to survive a reload.
   */
  readonly writeDefault?: boolean;
}

/** Below this width a strip is a phone's: tabs past the fourth move into "More". */
const PHONE_QUERY = "(max-width: 47.99rem)";
/** A strip with this many tabs or fewer always shows them all. */
const MORE_ABOVE = 5;
/** Tabs a phone shows before "More". The selected tab takes the last place when it is one of the rest. */
const PHONE_SHOWN = 4;
/**
 * How far the fade reaches in from an overflowing edge. A selected tab is
 * scrolled to clear of it, so its focus ring is never under the fade.
 */
const FADE_PX = 24;

/**
 * Whether this is a phone-width screen. Read after mount and never in the first
 * render, so the server and the first client render draw the same strip. With no
 * matchMedia (jsdom, some older browsers) every tab stays on screen.
 */
function usePhoneWidth(): boolean {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(PHONE_QUERY);
    const update = () => setPhone(query.matches === true);
    update();
    if (typeof query.addEventListener !== "function") return;
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return phone;
}

interface Overflow {
  readonly left: boolean;
  readonly right: boolean;
}

/**
 * Which edges of a scrolling strip have something cut off. Read on scroll and on
 * resize, so the fade comes and goes with the content, and a strip that fits
 * never shows one.
 */
function useOverflow(
  strip: RefObject<HTMLDivElement | null>,
  layoutKey: string,
): [Overflow, () => void] {
  const [overflow, setOverflow] = useState<Overflow>({ left: false, right: false });
  const measure = useCallback(() => {
    const el = strip.current;
    if (el == null) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setOverflow((was) => (was.left === left && was.right === right ? was : { left, right }));
  }, [strip]);
  useEffect(() => {
    measure();
    const el = strip.current;
    if (el == null || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    // A count or a label that grows makes the row wider without resizing the strip,
    // so each tab is watched as well.
    for (const child of Array.from(el.children)) observer.observe(child);
    return () => observer.disconnect();
  }, [strip, measure, layoutKey]);
  return [overflow, measure];
}

/**
 * The fade, as a mask on the strip. A mask only paints, so taps go through it
 * to the tab underneath.
 */
function fadeMask(overflow: Overflow): CSSProperties | undefined {
  if (!overflow.left && !overflow.right) return undefined;
  const start = overflow.left ? `transparent 0, #000 ${FADE_PX}px` : "#000 0";
  const end = overflow.right ? `#000 calc(100% - ${FADE_PX}px), transparent 100%` : "#000 100%";
  const image = `linear-gradient(to right, ${start}, ${end})`;
  return { maskImage: image, WebkitMaskImage: image };
}

/**
 * Scrolls the strip, never the page, until the tab sits clear of the fade. Measured
 * from bounding boxes, so it does not depend on which element is the offset parent.
 */
function revealTab(strip: HTMLElement, tab: HTMLElement): void {
  const edges = strip.getBoundingClientRect();
  const box = tab.getBoundingClientRect();
  const left = edges.left + FADE_PX;
  const right = edges.right - FADE_PX;
  if (box.left < left) strip.scrollLeft -= left - box.left;
  else if (box.right > right) strip.scrollLeft += box.right - right;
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
  writeDefault = false,
}: TabsProps) {
  const baseId = useId();
  const [internal, setInternal] = useState(defaultTab ?? tabs[0]?.id ?? "");
  const isControlled = activeTab !== undefined;
  const refs = useRef(new Map<string, HTMLButtonElement>());

  const tabIds = tabs.map((tab) => tab.id);
  const fallbackId = defaultTab ?? tabs[0]?.id ?? "";
  // The hash names this strip's tab only when it is one of ours; anything else
  // in the hash is somebody else's and is left alone.
  const hash = useHashSnapshot();
  const raw = syncHash ? readHashValue(hash, hashKey) : undefined;
  const hashed = raw !== undefined && tabIds.includes(raw) ? raw : undefined;
  // The tab the state holds, without the address. The hash effect below reconciles
  // the state to the address after paint; the render takes the address at once, so
  // a strip that mounts with a tab already named (a late-loading screen, a refresh)
  // never draws the default for a frame. During hydration the hash reads as empty,
  // so the server render is still the default.
  const shown = isControlled ? activeTab : internal;
  const active = isControlled ? activeTab : (hashed ?? internal);

  // Every change of tab, whether from a tap, the keyboard, the hash or Back,
  // goes through here so a strip whose parent holds the state follows too.
  const apply = (id: string) => {
    if (!isControlled) setInternal(id);
    onTabChange?.(id);
  };

  const select = (id: string) => {
    apply(id);
    if (syncHash) {
      const clear = id === fallbackId && !writeDefault;
      setHashValue(hashKey, clear ? undefined : id, tabIds);
    }
  };

  // The latest tab and handler, for the hash effect below, which runs only
  // when the hash itself changes.
  // `shown`, not `active`: the effect reconciles the held state to the address, and
  // the address has already been taken by the render above.
  const latest = useRef({ shown, apply });
  useEffect(() => {
    latest.current = { shown, apply };
  });

  // The hash drives the tab: on mount (a link or a refresh), on a manual edit,
  // and on Back/Forward. A hash that is cleared returns the strip to its default.
  const previous = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!syncHash) return;
    const before = previous.current;
    previous.current = hashed;
    if (hashed !== undefined) {
      if (hashed !== latest.current.shown) latest.current.apply(hashed);
    } else if (before !== undefined) {
      latest.current.apply(fallbackId);
    }
    // `fallbackId` is derived from the props above; the hash is the trigger.
  }, [hashed, syncHash]);

  // A phone gets four tabs and a "More" menu for the rest, once there are more
  // than five. The selected tab always stays on the strip: when it is one of the
  // rest, it takes the fourth place.
  const phone = usePhoneWidth();
  const collapsed = phone && tabs.length > MORE_ABOVE;
  const picked = tabs.findIndex((tab) => tab.id === active);
  const visible = !collapsed
    ? tabs
    : picked >= PHONE_SHOWN
      ? tabs.slice(0, PHONE_SHOWN - 1).concat(tabs.slice(picked, picked + 1))
      : tabs.slice(0, PHONE_SHOWN);
  const rest = collapsed ? tabs.filter((tab) => !visible.includes(tab)) : [];
  const visibleKey = visible.map((tab) => tab.id).join(",");
  const menuId = `${baseId}-more`;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuShown = collapsed && menuOpen;
  const moreButton = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  // A menu left open must not reopen when the strip next collapses, say after a
  // rotation to a wider screen and back.
  useEffect(() => {
    if (!collapsed) setMenuOpen(false);
  }, [collapsed]);

  // The menu closes on a tap outside it. The More button is left out so its own
  // press can toggle the menu.
  useEffect(() => {
    if (!menuShown) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menu.current?.contains(target) || moreButton.current?.contains(target)) return;
      setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [menuShown]);

  // Opening the menu puts focus on its first item, so the keyboard lands where
  // the menu is.
  useEffect(() => {
    if (menuShown) menu.current?.querySelector<HTMLButtonElement>("[role=menuitemradio]")?.focus();
  }, [menuShown]);

  // The open tab is always on screen: a strip wider than a phone scrolls it
  // into view rather than leaving "you are here" past the edge. The strip
  // scrolls, never the page. Runs again when the phone layout changes, since
  // that moves tabs in and out of the strip.
  const strip = useRef<HTMLDivElement>(null);
  const [overflow, measure] = useOverflow(strip, visibleKey);
  useEffect(() => {
    const track = strip.current;
    const tab = refs.current.get(active);
    if (track == null || tab == null) return;
    revealTab(track, tab);
  }, [active, collapsed]);

  // Once, on arrival: the tab a legacy `?tab=` link names, if the hash does not
  // name one. Read straight from the address, and not written back to it.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current || typeof window === "undefined") return;
    arrived.current = true;
    // A hash that already names this strip's tab wins, whoever keeps it there.
    if (readHashValue(window.location.hash, hashKey) !== undefined) return;
    const wanted = new URLSearchParams(window.location.search)
      .getAll("tab")
      .find((id) => tabs.some((tab) => tab.id === id));
    if (wanted !== undefined && wanted !== active) apply(wanted);
    // Runs once, on arrival, by design.
  }, []);

  // The arrows walk the tabs on the strip. Tabs in "More" have no button here to
  // focus, so the walk stops at the strip's own ends.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = visible.findIndex((tab) => tab.id === active);
    if (index === -1) return;

    const move = (to: number) => {
      const next = visible[(to + visible.length) % visible.length];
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
    else if (event.key === "End") move(visible.length - 1);
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      // Stops at the menu, so an Escape here does not also close a dialog the
      // strip sits in.
      event.stopPropagation();
      setMenuOpen(false);
      moreButton.current?.focus();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const items = Array.from(
      menu.current?.querySelectorAll<HTMLButtonElement>("[role=menuitemradio]") ?? [],
    );
    const step = event.key === "ArrowDown" ? 1 : -1;
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      at === -1
        ? items[step > 0 ? 0 : items.length - 1]
        : items[(at + step + items.length) % items.length];
    event.preventDefault();
    next?.focus();
  };

  return (
    <div>
      <div className={collapsed ? "relative flex items-stretch gap-2" : undefined}>
        <div
          ref={strip}
          role="tablist"
          aria-label={label}
          onKeyDown={onKeyDown}
          // A tab reached by the keyboard (Tab into the strip, or an arrow) is scrolled
          // clear of the fade, so its focus ring is never under it.
          onFocus={(event) => {
            if (strip.current != null) revealTab(strip.current, event.target as HTMLElement);
          }}
          onScroll={measure}
          style={fadeMask(overflow)}
          className={collapsed ? `${SEGMENT_TRACK_CLASS} min-w-0 flex-1` : SEGMENT_TRACK_CLASS}
        >
          {visible.map((tab) => {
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

        {collapsed ? (
          <>
            <button
              ref={moreButton}
              type="button"
              aria-haspopup="menu"
              aria-expanded={menuShown}
              aria-controls={menuShown ? menuId : undefined}
              onClick={() => setMenuOpen((was) => !was)}
              className={[
                "inline-flex min-h-target shrink-0 items-center gap-1 rounded-density px-3 text-sm font-medium",
                "focus-visible:outline-2 focus-visible:outline-action",
                menuShown ? "bg-panel text-ink shadow-card" : "bg-raised text-muted hover:text-ink",
              ].join(" ")}
            >
              More
              {menuShown ? (
                <CaretUp aria-hidden size={14} weight="bold" />
              ) : (
                <CaretDown aria-hidden size={14} weight="bold" />
              )}
            </button>
            {menuShown ? (
              <div
                ref={menu}
                id={menuId}
                role="menu"
                aria-label={label}
                onKeyDown={onMenuKeyDown}
                // Tabbing out of the menu closes it, so it does not hang open over the
                // page while focus is elsewhere. A blur with no new target is a tap on
                // the menu's own gaps, which the pointer handler covers.
                onBlur={(event) => {
                  const to = event.relatedTarget as Node | null;
                  if (to != null && !event.currentTarget.contains(to)) setMenuOpen(false);
                }}
                className="absolute right-0 top-full z-20 mt-1 flex min-w-[12rem] flex-col gap-1 rounded-density border border-rule bg-panel p-1 shadow-card"
              >
                {rest.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={tab.id === active}
                    data-tab-id={tab.id}
                    // Picking a tab is the same as tapping it: the hash, the
                    // callbacks, the selection. Focus goes back to the button
                    // that opened the menu, since the item is about to go.
                    onClick={() => {
                      setMenuOpen(false);
                      moreButton.current?.focus();
                      select(tab.id);
                    }}
                    className="inline-flex min-h-target items-center justify-between gap-2 rounded-density px-3 text-left text-sm text-ink hover:bg-raised focus-visible:outline-2 focus-visible:outline-action"
                  >
                    {tab.label}
                    {tab.adornment === undefined ? null : (
                      <span className="gf-numeric inline-flex min-w-[1.5em] items-center justify-center rounded-full bg-panel px-1.5 text-xs leading-5 text-muted">
                        {tab.adornment}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            ) : null}
          </>
        ) : null}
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
