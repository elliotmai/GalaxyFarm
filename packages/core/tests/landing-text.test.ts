import { describe, expect, it } from "vitest";

import { LANDING_DEFAULTS, resolveLandingText } from "../src/entities/landing-text.js";

/**
 * The public landing page's words (spec §5.1, §7).
 *
 * The property that matters is that a blank field can never blank the page:
 * an empty box in settings means the shipped text, not an empty heading.
 */
describe("resolveLandingText", () => {
  it("falls back to the shipped text when nothing is configured", () => {
    expect(resolveLandingText(undefined)).toEqual({
      region: LANDING_DEFAULTS.region,
      headline: LANDING_DEFAULTS.headline,
      summary: LANDING_DEFAULTS.summary,
      location: LANDING_DEFAULTS.location,
    });
  });

  it("treats undefined and blank fields as the default", () => {
    const resolved = resolveLandingText({
      landingRegion: "",
      landingHeadline: "   ",
      landingSummary: undefined,
      landingLocation: "\n\t",
    });

    expect(resolved.region).toBe(LANDING_DEFAULTS.region);
    expect(resolved.headline).toBe(LANDING_DEFAULTS.headline);
    expect(resolved.summary).toBe(LANDING_DEFAULTS.summary);
    expect(resolved.location).toBe(LANDING_DEFAULTS.location);
  });

  it("uses configured values, trimmed", () => {
    expect(
      resolveLandingText({
        landingRegion: "  Jack County, Texas  ",
        landingHeadline: "A cow-calf operation.",
        landingSummary: " We raise Angus cattle. ",
        landingLocation: "Bryson, Texas",
      }),
    ).toEqual({
      region: "Jack County, Texas",
      headline: "A cow-calf operation.",
      summary: "We raise Angus cattle.",
      location: "Bryson, Texas",
    });
  });

  it("falls back field by field, not all or nothing", () => {
    const resolved = resolveLandingText({ landingHeadline: "New headline." });

    expect(resolved.headline).toBe("New headline.");
    expect(resolved.region).toBe(LANDING_DEFAULTS.region);
    expect(resolved.summary).toBe(LANDING_DEFAULTS.summary);
    expect(resolved.location).toBe(LANDING_DEFAULTS.location);
  });

  it("treats null columns and non-strings as the default, not a crash", () => {
    // Postgres returns null for unfilled nullable columns.
    const resolved = resolveLandingText({
      landingRegion: null,
      landingHeadline: null,
      landingSummary: 12,
      landingLocation: null,
    } as unknown as Parameters<typeof resolveLandingText>[0]);

    expect(resolved).toEqual({
      region: LANDING_DEFAULTS.region,
      headline: LANDING_DEFAULTS.headline,
      summary: LANDING_DEFAULTS.summary,
      location: LANDING_DEFAULTS.location,
    });
  });
});
