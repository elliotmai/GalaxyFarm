import { describe, expect, it } from "vitest";

import type { CoopEvent } from "../src/domain/coop.js";
import { doorReadingOf, doorWords, readingAgeWords } from "../src/domain/coop-door.js";

/** The pop door's last reading, and how old it is (spec §5.4). */

const NOW = new Date(2026, 11, 7, 9, 0, 0);
const at = (minutesAgo: number) => new Date(NOW.getTime() - minutesAgo * 60_000);

function door(
  id: number,
  doorOpen: boolean | null,
  minutesAgo: number,
  kind: CoopEvent["kind"] = "door",
): CoopEvent {
  return {
    id,
    reader: "pop door",
    role: "door",
    kind,
    tag: null,
    doorOpen,
    reads: 1,
    firstAt: at(minutesAgo),
    lastAt: at(minutesAgo),
  };
}

describe("doorReadingOf", () => {
  it("takes the newest door state, whatever order the events came in", () => {
    const events = [door(1, true, 30), door(2, false, 12), door(3, true, 45)];
    expect(doorReadingOf(events)).toEqual({ open: false, at: at(12) });
  });

  it("ignores tag and boot events and door events with no state", () => {
    const events = [door(1, true, 5, "tag"), door(2, null, 4), door(3, false, 20, "boot")];
    expect(doorReadingOf(events)).toBeUndefined();
  });
});

describe("readingAgeWords", () => {
  it("says how old a reading is in minutes and hours", () => {
    expect(readingAgeWords(at(0), NOW)).toBe("just now");
    expect(readingAgeWords(at(12), NOW)).toBe("12 min ago");
    expect(readingAgeWords(at(120), NOW)).toBe("2 h ago");
    expect(readingAgeWords(at(125), NOW)).toBe("2 h 5 min ago");
  });
});

describe("doorWords", () => {
  it("reads closed, 12 min ago", () => {
    expect(doorWords({ open: false, at: at(12) }, NOW)).toBe("closed, 12 min ago");
    expect(doorWords({ open: true, at: at(0) }, NOW)).toBe("open, just now");
  });

  it("says so when there is no reading", () => {
    expect(doorWords(undefined, NOW)).toBe("no reading yet");
  });
});
