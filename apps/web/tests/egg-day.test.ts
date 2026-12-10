import { describe, expect, it } from "vitest";

import { eggsLoggedOn } from "@/lib/egg-day";

describe("eggs already logged that day", () => {
  // 6:02 PM on the device is already the next day in UTC anywhere west of it.
  const evening = { collectedOn: new Date(2026, 11, 8, 18, 2), total: 9, flockId: "a" };
  const nextMorning = { collectedOn: new Date(2026, 11, 9, 7, 30), total: 4, flockId: "b" };

  it("counts an evening basket toward the day it was collected", () => {
    expect(eggsLoggedOn([evening, nextMorning], "2026-12-08", "")).toBe(9);
    expect(eggsLoggedOn([evening, nextMorning], "2026-12-09", "")).toBe(4);
  });

  it("keeps to one flock when one is chosen", () => {
    expect(eggsLoggedOn([evening, { ...evening, flockId: "b", total: 2 }], "2026-12-08", "b")).toBe(
      2,
    );
  });
});
