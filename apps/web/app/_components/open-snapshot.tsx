"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import {
  SNAPSHOT_MAX_HOLD_MS,
  SNAPSHOT_OVERLAY_ID,
  rememberPath,
  snapshotBootScript,
  snapshotIndexKey,
  snapshotKey,
  takeSnapshot,
} from "@/lib/open-snapshot";

/**
 * How long a screen's content has to sit still before it counts as drawn.
 *
 * "Nothing is loading" is not enough on its own: a screen built from many
 * reads can be free of skeletons while its parts are still arriving one by
 * one, and lifting the picture then shows exactly the half-drawn, jumping page
 * it was put up to hide. So the page also has to have stopped changing.
 */
export const QUIET_TO_LIFT_MS = 300;

/**
 * Stiller still before a screen is saved on the way past: the copy is what the
 * next open paints, so a copy taken mid-load would paint a page without its
 * data. Also long enough that tapping through three pages saves none of them.
 */
export const QUIET_TO_SAVE_MS = 1_200;

/** How long after arriving on a screen to keep waiting for it to go still. */
const SAVE_WAIT_MS = 15_000;

/**
 * The inline script that paints the last copy of this screen (see
 * `lib/open-snapshot.ts`). Rendered by the surface's server layout as the
 * first thing inside it, so it runs while the document is still parsing.
 */
export function OpenSnapshotBoot({ scope }: { readonly scope: string }) {
  return <script dangerouslySetInnerHTML={{ __html: snapshotBootScript(scope) }} />;
}

/** The live surface element, never the copy inside the overlay. */
function liveSurface(surface: string): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>(`[data-surface="${surface}"]`)].find(
    (element) => element.closest(`#${SNAPSHOT_OVERLAY_ID}`) === null,
  );
}

/**
 * When the live page's content last changed.
 *
 * Watches the page's `main` (falling back to the whole surface), not the nav,
 * so the sync badge ticking over does not count as the page still drawing.
 */
function watchQuiet(surface: string): {
  readonly quietFor: () => number;
  readonly stop: () => void;
} {
  let last = Date.now();
  const live = liveSurface(surface);
  const target = live?.querySelector("main") ?? live;
  if (target === undefined || target === null || typeof MutationObserver === "undefined") {
    return { quietFor: () => Date.now() - last, stop: () => undefined };
  }
  const observer = new MutationObserver(() => {
    last = Date.now();
  });
  observer.observe(target, { subtree: true, childList: true, characterData: true });
  return { quietFor: () => Date.now() - last, stop: () => observer.disconnect() };
}

function isBusy(surface: string): boolean {
  const live = liveSurface(surface);
  return live === undefined || live.querySelector('[aria-busy="true"]') !== null;
}

function save(surface: string, scope: string): void {
  try {
    const element = liveSurface(surface);
    if (element === undefined) return;
    const path = `${location.pathname}${location.search}`;
    const snapshot = takeSnapshot(element, path, Date.now());
    if (snapshot === undefined) return;

    const indexKey = snapshotIndexKey(scope);
    let stored: unknown;
    try {
      stored = JSON.parse(localStorage.getItem(indexKey) ?? "[]");
    } catch {
      stored = [];
    }
    const { index, evict } = rememberPath(stored, path);
    for (const old of evict) localStorage.removeItem(snapshotKey(scope, old));
    localStorage.setItem(snapshotKey(scope, path), JSON.stringify(snapshot));
    localStorage.setItem(indexKey, JSON.stringify(index));
  } catch {
    // Full storage, a private window, blocked site data: no picture next
    // time, which is exactly how the app opened before this existed.
  }
}

/**
 * Lifts the picture once the real page has its data, and keeps the copies
 * up to date: when the app is put away, and on the way past any screen
 * somebody stayed on.
 */
export function OpenSnapshotKeeper({
  surface,
  scope,
}: {
  /** The `data-surface` value of the element to copy. */
  readonly surface: string;
  /** From `snapshotScope`: the surface and the signed-in actor. */
  readonly scope: string;
}) {
  const pathname = usePathname();

  // The handoff, once, when the surface first mounts.
  useEffect(() => {
    const overlay = document.getElementById(SNAPSHOT_OVERLAY_ID);
    if (overlay === null) return;

    const started = Date.now();
    const quiet = watchQuiet(surface);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let done = false;

    const lift = () => {
      if (done) return;
      done = true;
      quiet.stop();
      // Two frames, so the real rows have painted before the picture goes.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          overlay.style.opacity = "0";
          // crud-guard: allow-unconfirmed — lifts a picture of the screen, nothing persisted
          setTimeout(() => overlay.remove(), 160);
        }),
      );
    };

    const check = () => {
      const settled = !isBusy(surface) && quiet.quietFor() >= QUIET_TO_LIFT_MS;
      if (settled || Date.now() - started > SNAPSHOT_MAX_HOLD_MS) {
        lift();
        return;
      }
      timer = setTimeout(check, 50);
    };
    check();

    return () => {
      if (timer !== undefined) clearTimeout(timer);
      quiet.stop();
      // crud-guard: allow-unconfirmed — lifts a picture of the screen, nothing persisted
      if (!done) overlay.remove();
    };
  }, [surface]);

  // Put away: the screen as it stands is what the next open paints.
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === "hidden") save(surface, scope);
    };
    const onPageHide = () => save(surface, scope);
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [surface, scope]);

  // Passing through: a screen somebody stayed on for a moment keeps a copy, so
  // the start page has one even when the phone is put down somewhere else.
  // Only once it has finished drawing, so the copy is never a half-loaded page.
  useEffect(() => {
    const arrived = Date.now();
    const quiet = watchQuiet(surface);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      if (!isBusy(surface) && quiet.quietFor() >= QUIET_TO_SAVE_MS) {
        save(surface, scope);
        quiet.stop();
        return;
      }
      if (Date.now() - arrived > SAVE_WAIT_MS) {
        quiet.stop();
        return;
      }
      timer = setTimeout(check, 250);
    };
    timer = setTimeout(check, 250);
    return () => {
      if (timer !== undefined) clearTimeout(timer);
      quiet.stop();
    };
  }, [surface, scope, pathname]);

  return null;
}
