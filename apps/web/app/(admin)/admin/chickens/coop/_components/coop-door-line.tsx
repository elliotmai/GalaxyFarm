"use client";

import { doorWords } from "@galaxy-farm/module-poultry";

import { useCoop } from "./use-coop";
import { useDoor } from "./use-door";

/**
 * The pop door in one line, for pages about the flock (spec §5.4).
 *
 * Shows the last reading kept on this device at once, then the live one from
 * Hive when it arrives. Renders nothing when there is no reading at all and
 * the coop is not connected, so a farm without the coop has no empty line.
 */
export function CoopDoorLine() {
  const { state } = useCoop();
  const door = useDoor(state);
  if (door.reading === undefined && !door.live) return null;
  return (
    <p className="text-sm text-muted">
      Pop door:{" "}
      <span className="font-semibold text-ink">{doorWords(door.reading, new Date())}</span>
      {door.live ? "" : " · last stored reading"}
    </p>
  );
}
