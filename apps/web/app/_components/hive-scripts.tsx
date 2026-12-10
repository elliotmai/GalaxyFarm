"use client";

import { useEffect } from "react";

const HIVE_ORIGIN = "https://hive.flyingdoublemranch.com";

/**
 * Hive's two scripts (hive-chrome.js answers the frame handshake and fills the
 * Hive slot; hive-track.js sends usage for Insights), loaded after the page.
 *
 * `next/script` (afterInteractive) appends its element to <body> from an
 * effect. That effect can run while React is still hydrating a boundary under
 * <body>, and a node appearing among the body's children mid-hydration is
 * React #418 (the whole document is re-rendered). So the scripts are added to
 * <head>, which React does not walk children of, and only once the window has
 * loaded, when hydration is long done. A script that fails to load (Hive
 * unreachable, blocked, offline) is dropped quietly: the farm works without it.
 */
export function HiveScripts() {
  useEffect(() => {
    let cancelled = false;
    const added: HTMLScriptElement[] = [];

    function add(src: string, onload?: () => void) {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.onload = () => onload?.();
      // crud-guard: allow-unconfirmed — drops a script tag that failed to load; nothing is stored
      script.onerror = () => script.remove();
      document.head.appendChild(script);
      added.push(script);
    }

    function startTracking() {
      let tries = 0;
      const attempt = () => {
        if (cancelled) return;
        const track = (window as unknown as { hiveTrack?: { start: (o: { app: string }) => void } })
          .hiveTrack;
        if (track !== undefined) {
          track.start({ app: "galaxyfarm" });
          return;
        }
        tries += 1;
        if (tries < 20) window.setTimeout(attempt, 500);
      };
      attempt();
    }

    function load() {
      if (cancelled) return;
      add(`${HIVE_ORIGIN}/hive-track.js`, startTracking);
      add(`${HIVE_ORIGIN}/hive-chrome.js`);
    }

    if (document.readyState === "complete") load();
    else window.addEventListener("load", load, { once: true });

    return () => {
      cancelled = true;
      window.removeEventListener("load", load);
    };
  }, []);

  return null;
}
