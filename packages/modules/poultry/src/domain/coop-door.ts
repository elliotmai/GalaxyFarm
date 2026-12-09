import type { CoopEvent, CoopSnapshot } from "./coop.js";

/**
 * The pop door's last reading (spec §5.4 "Coop readers").
 *
 * The door reader reports open or closed whenever it changes, so the newest
 * door event is the door's state until the next one. Pure: the screen decides
 * whether that reading came live from Hive or was stored on the device.
 */

export interface DoorReading {
  readonly open: boolean;
  /** When the reader last said so. */
  readonly at: Date;
}

const MINUTE = 60_000;

/** The newest door reading in a list of events, or undefined when there is none. */
export function doorReadingOf(events: readonly CoopEvent[]): DoorReading | undefined {
  let newest: DoorReading | undefined;
  for (const event of events) {
    if (event.kind !== "door" || event.doorOpen === null) continue;
    if (newest === undefined || event.lastAt.getTime() > newest.at.getTime()) {
      newest = { open: event.doorOpen, at: event.lastAt };
    }
  }
  return newest;
}

export function doorReadingFromSnapshot(snapshot: Pick<CoopSnapshot, "events">) {
  return doorReadingOf(snapshot.events);
}

/** "just now", "12 min ago", "2 h 5 min ago": how old a reading is. */
export function readingAgeWords(at: Date, now: Date): string {
  const minutes = Math.floor(Math.max(0, now.getTime() - at.getTime()) / MINUTE);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h ago` : `${hours} h ${rest} min ago`;
}

/** The door in words with its age: "closed, 12 min ago". */
export function doorWords(reading: DoorReading | undefined, now: Date): string {
  if (reading === undefined) return "no reading yet";
  return `${reading.open ? "open" : "closed"}, ${readingAgeWords(reading.at, now)}`;
}
