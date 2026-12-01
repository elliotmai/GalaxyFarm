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
 * How long a screen has to sit settled before it is saved on the way past.
 *
 * Long enough that tapping through three pages does not serialize all three,
 * short enough that a screen somebody actually looked at is kept.
 */
const SAVE_AFTER_MS = 1_500;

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
    let timer: ReturnType<typeof setTimeout> | undefined;
    let done = false;

    const lift = () => {
      if (done) return;
      done = true;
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
      const live = liveSurface(surface);
      const settled = live !== undefined && live.querySelector('[aria-busy="true"]') === null;
      if (settled || Date.now() - started > SNAPSHOT_MAX_HOLD_MS) {
        lift();
        return;
      }
      timer = setTimeout(check, 50);
    };
    check();

    return () => {
      if (timer !== undefined) clearTimeout(timer);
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
  useEffect(() => {
    const timer = setTimeout(() => save(surface, scope), SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [surface, scope, pathname]);

  return null;
}
