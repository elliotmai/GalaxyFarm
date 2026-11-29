"use client";

import { useCallback, useEffect, useState } from "react";

import type { CoopEvent, CoopReader, CoopSnapshot, CoopTag } from "@galaxy-farm/module-poultry";

/**
 * The coop readers, live (spec §5.4 "Coop readers").
 *
 * Polled rather than pushed: the readings are Hive's and come through this
 * app's server, and a read every twenty seconds is as live as a hen walking
 * through a door needs. Polling stops while the tab is hidden, so a phone in a
 * pocket costs nothing, and starts again the moment it is looked at.
 */

export const COOP_POLL_MS = 20_000;

export type CoopState =
  | { readonly status: "loading" }
  | { readonly status: "not-connected" }
  | { readonly status: "unreachable"; readonly last?: CoopSnapshot | undefined }
  | { readonly status: "ready"; readonly snapshot: CoopSnapshot };

interface Wire {
  readonly connected: boolean;
  readonly error?: string;
  readonly readers?: readonly (Omit<CoopReader, "lastSeenAt"> & { lastSeenAt: string | null })[];
  readonly tags?: readonly CoopTag[];
  readonly events?: readonly (Omit<CoopEvent, "firstAt" | "lastAt"> & {
    firstAt: string;
    lastAt: string;
  })[];
  readonly readAt?: string;
}

export function parseCoop(wire: Wire): CoopSnapshot | undefined {
  if (!wire.connected || wire.readers === undefined) return undefined;
  return {
    readers: wire.readers.map((reader) => ({
      ...reader,
      lastSeenAt: reader.lastSeenAt === null ? null : new Date(reader.lastSeenAt),
    })),
    tags: wire.tags ?? [],
    events: (wire.events ?? []).map((event) => ({
      ...event,
      firstAt: new Date(event.firstAt),
      lastAt: new Date(event.lastAt),
    })),
    readAt: new Date(wire.readAt ?? Date.now()),
  };
}

export function useCoop(): { readonly state: CoopState; readonly refresh: () => Promise<void> } {
  const [state, setState] = useState<CoopState>({ status: "loading" });

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/coop", { cache: "no-store" });
      const wire = (await response.json()) as Wire;
      if (!wire.connected) {
        setState({ status: "not-connected" });
        return;
      }
      const snapshot = response.ok ? parseCoop(wire) : undefined;
      setState((previous) =>
        snapshot !== undefined
          ? { status: "ready", snapshot }
          : {
              status: "unreachable",
              last: previous.status === "ready" ? previous.snapshot : undefined,
            },
      );
    } catch {
      setState((previous) => ({
        status: "unreachable",
        last: previous.status === "ready" ? previous.snapshot : undefined,
      }));
    }
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      if (timer !== undefined) return;
      void refresh();
      timer = setInterval(() => void refresh(), COOP_POLL_MS);
    };
    const stop = () => {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    };
    const onVisibility = () => (document.visibilityState === "hidden" ? stop() : start());
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [refresh]);

  return { state, refresh };
}
