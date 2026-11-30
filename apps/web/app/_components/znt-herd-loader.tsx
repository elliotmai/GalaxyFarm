"use client";

import { useEffect } from "react";

import { rememberZntHerd, type ZntHerd } from "@/lib/znt-herd";

/**
 * Keeps the browser's copy of ZNT's breeding herd current, so the cattle feed
 * chore on the day sheet carries today's head count (`znt-herd.ts`).
 *
 * Asks on mount, every ten minutes, and when the screen comes back into view.
 * Offline or unlinked, it leaves the last copy alone: the chore still shows,
 * with the head count it last heard.
 */
const EVERY_MS = 10 * 60 * 1000;

export function ZntHerdLoader() {
  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const response = await fetch("/api/znt", { cache: "no-store" });
        if (!response.ok) return;
        const body = (await response.json()) as {
          propertyId: string;
          connected: boolean;
          herd?: ZntHerd;
        };
        if (!live) return;
        rememberZntHerd(body.propertyId, body.connected ? body.herd : undefined);
      } catch {
        // No signal: keep what we had.
      }
    };
    void load();
    const timer = setInterval(() => void load(), EVERY_MS);
    const back = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, []);
  return null;
}
