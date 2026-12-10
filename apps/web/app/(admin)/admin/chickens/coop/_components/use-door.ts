"use client";

import { useEffect, useState } from "react";

import { doorReadingFromSnapshot, type DoorReading } from "@galaxy-farm/module-poultry";

import { recallDoor, rememberDoor } from "@/lib/coop-door-memory";

import type { CoopState } from "./use-coop";

/**
 * The pop door, shown at once and kept current (spec §5.4).
 *
 * Starts from the last reading kept on this device, so the screen never waits
 * on Hive to say where the door is. A live reading replaces it and is kept for
 * next time. `live` says which one is on the screen.
 */
export function useDoor(state: CoopState): {
  readonly reading: DoorReading | undefined;
  readonly live: boolean;
} {
  const [reading, setReading] = useState<DoorReading | undefined>(() => recallDoor());
  const [live, setLive] = useState(false);

  useEffect(() => {
    if (state.status !== "ready") {
      setLive(false);
      return;
    }
    const fresh = doorReadingFromSnapshot(state.snapshot);
    setLive(fresh !== undefined);
    if (fresh === undefined) return;
    setReading(fresh);
    rememberDoor(fresh);
  }, [state]);

  return { reading, live };
}
