import type { DoorReading } from "@galaxy-farm/module-poultry";

/**
 * The pop door's last reading, kept on this device (spec §5.4).
 *
 * The live reading comes from Hive, a network call that can take a while or
 * fail. The last one that arrived is kept here so the coop screen can say
 * "closed, 12 min ago" the moment it opens, and keep saying it when Hive does
 * not answer. Best effort: a browser with no storage just shows no reading.
 */

const KEY = "gf.coop-door";

/** The stored form: the state and its time, as text. */
export function serializeDoor(reading: DoorReading): string {
  return JSON.stringify({ open: reading.open, at: reading.at.toISOString() });
}

/** Undefined for anything that is not a reading — a corrupt key is no reading. */
export function parseDoor(raw: string | null): DoorReading | undefined {
  if (raw === null) return undefined;
  try {
    const value = JSON.parse(raw) as { open?: unknown; at?: unknown };
    if (typeof value.open !== "boolean" || typeof value.at !== "string") return undefined;
    const at = new Date(value.at);
    return Number.isNaN(at.getTime()) ? undefined : { open: value.open, at };
  } catch {
    return undefined;
  }
}

export function recallDoor(): DoorReading | undefined {
  try {
    return parseDoor(window.localStorage.getItem(KEY));
  } catch {
    return undefined;
  }
}

export function rememberDoor(reading: DoorReading): void {
  try {
    window.localStorage.setItem(KEY, serializeDoor(reading));
  } catch {
    /* storage is full or blocked: the live reading still shows */
  }
}
