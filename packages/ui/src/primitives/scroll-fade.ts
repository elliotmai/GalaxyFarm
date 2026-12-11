"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, RefObject } from "react";

/**
 * How far the fade reaches in from an overflowing edge. A selected tab is
 * scrolled to clear of it, so its focus ring is never under the fade.
 */
const FADE_PX = 24;

/** The tab, chip or link that is the strip's current choice. */
const SELECTED = '[aria-selected="true"], [aria-pressed="true"], [aria-current="page"]';

interface Overflow {
  readonly left: boolean;
  readonly right: boolean;
}

export interface ScrollFade<T extends HTMLElement> {
  /** Put on the strip. */
  readonly ref: RefObject<T | null>;
  /**
   * Spread on the strip. Fades whichever side has more to scroll, and is
   * undefined (no mask) until measured, so the server render and the first
   * paint are the same and a strip that fits never shows one.
   */
  readonly style: CSSProperties | undefined;
}

/** A strip being watched: its scroll and size, and its children's sizes where the browser can say so. */
interface Watch {
  readonly el: HTMLElement;
  readonly observer: ResizeObserver | undefined;
  readonly stop: () => void;
}

/** What a person does to a strip with a hand or a key; a scroll alone can be ours. */
const TOUCHES = ["pointerdown", "wheel", "touchstart", "keydown"] as const;

function watchStrip(
  el: HTMLElement,
  measure: () => void,
  onResize: () => void,
  onTap: (event: Event) => void,
  onTouch: () => void,
): Watch {
  el.addEventListener("scroll", measure, { passive: true });
  el.addEventListener("click", onTap);
  for (const touch of TOUCHES) el.addEventListener(touch, onTouch, { passive: true });
  // jsdom and some older browsers have no ResizeObserver; the scroll and render
  // measures still apply there.
  const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(onResize);
  observer?.observe(el);
  return {
    el,
    observer,
    stop: () => {
      el.removeEventListener("scroll", measure);
      el.removeEventListener("click", onTap);
      for (const touch of TOUCHES) el.removeEventListener(touch, onTouch);
      observer?.disconnect();
    },
  };
}

/**
 * The fade on a scrolling chip or tab row, and the selected item brought into view.
 * Each strip is measured after every render rather than once, so a strip that
 * mounts behind a loading screen is watched when it appears, and a row whose tabs
 * changed is measured again. Nothing here changes a render: the state only moves
 * when a measured value does.
 */
export function useScrollFade<T extends HTMLElement = HTMLDivElement>(): ScrollFade<T> {
  const ref = useRef<T>(null);
  const [overflow, setOverflow] = useState<Overflow>({ left: false, right: false });
  const watching = useRef<Watch | null>(null);
  // The selection as of the last measure, so only a selection that is new is revealed.
  const revealed = useRef<Set<Element>>(new Set());
  // The element a click inside the strip landed on, for the next measure to read.
  const tapped = useRef<Element | null>(null);
  // Until the person touches the strip, a row that grows (tabs that arrive with the
  // data, a font that loads) would push the selection back out of view after it was
  // revealed. So the selection is revealed again each time the row's width changes.
  const touched = useRef(false);
  const settledWidth = useRef(-1);

  /** True when it revealed the selection, so the caller does not do it twice. */
  const keepInView = useCallback((): boolean => {
    const el = ref.current;
    if (el == null || touched.current || el.scrollWidth === settledWidth.current) return false;
    if (el.getBoundingClientRect().width === 0) return false;
    settledWidth.current = el.scrollWidth;
    for (const tab of Array.from(el.querySelectorAll<HTMLElement>(SELECTED))) revealTab(el, tab);
    return true;
  }, []);

  const measure = useCallback(() => {
    const el = ref.current;
    if (el == null) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setOverflow((was) => (was.left === left && was.right === right ? was : { left, right }));
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (watching.current?.el !== el) {
      watching.current?.stop();
      watching.current =
        el == null
          ? null
          : watchStrip(
              el,
              measure,
              () => {
                keepInView();
                measure();
              },
              (event) => {
                // A tap is a touch too, where a click arrives with no pointer event before it.
                touched.current = true;
                tapped.current = event.target instanceof Element ? event.target : null;
              },
              () => {
                touched.current = true;
              },
            );
    }
    if (el == null) return;
    // A count or a label that grows makes the row wider without resizing the strip,
    // so each tab is watched as well.
    for (const child of Array.from(el.children)) watching.current?.observer?.observe(child);
    measure();
    const tap = tapped.current;
    tapped.current = null;
    // A strip with no layout (hidden, or not yet drawn) cannot be scrolled to an item
    // yet. The selection is left unrecorded so the next render with a layout reveals it.
    if (el.getBoundingClientRect().width === 0) return;
    // Only a newly selected item is revealed. Un-pressing one chip of a multi-select
    // row reveals nothing. Clearing "All" by tapping the far chip reveals nothing
    // either: the tap landed elsewhere, so the strip stays under the finger.
    const before = revealed.current;
    const selected = Array.from(el.querySelectorAll<HTMLElement>(SELECTED));
    revealed.current = new Set(selected);
    if (keepInView()) return;
    for (const tab of selected) {
      if (before.has(tab) || (tap != null && !tab.contains(tap))) continue;
      revealTab(el, tab);
    }
  });

  useEffect(() => {
    const held = watching;
    return () => {
      held.current?.stop();
      held.current = null;
    };
  }, []);

  return { ref, style: fadeMask(overflow) };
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
 * Scrolls the strip, never the page, until the item sits clear of the fade. Measured
 * from bounding boxes, so it does not depend on which element is the offset parent.
 */
export function revealTab(strip: HTMLElement, tab: HTMLElement): void {
  const edges = strip.getBoundingClientRect();
  const box = tab.getBoundingClientRect();
  const left = edges.left + FADE_PX;
  const right = edges.right - FADE_PX;
  if (box.left < left) strip.scrollLeft -= left - box.left;
  else if (box.right > right) strip.scrollLeft += box.right - right;
}
