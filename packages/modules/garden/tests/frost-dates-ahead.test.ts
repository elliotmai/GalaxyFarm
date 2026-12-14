import { describe, expect, it } from "vitest";

import { frostDatesAhead } from "../src/domain/season-plan.js";

describe("frostDatesAhead", () => {
  it("keeps this year's dates until the first fall frost", () => {
    const dates = frostDatesAhead("8a", new Date("2026-06-01T12:00:00"));
    expect(dates?.lastSpringFrost.getFullYear()).toBe(2026);
  });

  it("moves to next year's season once this year's fall frost has passed", () => {
    const dates = frostDatesAhead("8a", new Date("2026-12-14T12:00:00"));
    expect(dates?.lastSpringFrost.getFullYear()).toBe(2027);
    expect(dates?.lastSpringFrost.getMonth()).toBe(2);
    expect(dates?.firstFallFrost.getFullYear()).toBe(2027);
  });

  it("is undefined without a zone or the farm's own dates", () => {
    expect(frostDatesAhead(undefined, new Date())).toBeUndefined();
  });
});
