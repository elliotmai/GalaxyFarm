import { describe, expect, it } from "vitest";

import { unsettled } from "../app/(kiosk)/kiosk/_components/tap-overrides.js";

/**
 * How long a barn screen keeps a tap's own answer (decision 99): until the
 * synced store says the same, or the tick is no longer on the screen.
 */
describe("unsettled", () => {
  const taps = new Map([
    ["agreed", true],
    ["waiting", true],
    ["gone", false],
  ]);

  it("keeps a tap the store has not caught up with, and drops the rest", () => {
    const stored = new Map([
      ["agreed", true],
      ["waiting", false],
    ]);
    expect([...unsettled(taps, stored)]).toEqual([["waiting", true]]);
  });

  it("hands the same map back when nothing settled, so no render is spent", () => {
    const stored = new Map([
      ["agreed", false],
      ["waiting", false],
      ["gone", true],
    ]);
    expect(unsettled(taps, stored)).toBe(taps);
  });
});
