import { describe, expect, it } from "vitest";

import { LANDING_DEFAULTS, type BrandingConfig, type Ulid } from "@galaxy-farm/core";

import { landingBrandingFrom } from "../lib/landing-branding.js";

/**
 * What the public landing page says when the database is not consulted or
 * cannot answer (spec §4.2, §7). The DB read itself is a thin wrapper around
 * this; the rule worth pinning is that no config means the environment names
 * and the shipped words, and a configured business name switches the sentence.
 */

const ID = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;

function config(overrides: Partial<BrandingConfig> = {}): BrandingConfig {
  return {
    id: ID,
    propertyId: PROPERTY,
    farmName: "Stored Farm",
    ...overrides,
  } as unknown as BrandingConfig;
}

describe("landingBrandingFrom", () => {
  it("uses the environment names and shipped text when there is no config", () => {
    const result = landingBrandingFrom(undefined, {
      NEXT_PUBLIC_FARM_NAME: "Env Farm",
    });

    expect(result.farmName).toBe("Env Farm");
    expect(result.businessName).toBeUndefined();
    expect(result.landing.headline).toBe(LANDING_DEFAULTS.headline);
    expect(result.landing.location).toBe(LANDING_DEFAULTS.location);
  });

  it("prefers the stored farm name over the environment", () => {
    const result = landingBrandingFrom(config({ farmName: "Stored Farm" }), {
      NEXT_PUBLIC_FARM_NAME: "Env Farm",
    });

    expect(result.farmName).toBe("Stored Farm");
  });

  it("takes the business name from config, then the environment, and treats blank as none", () => {
    expect(
      landingBrandingFrom(config({ businessName: "Show Calf Co" }), {
        NEXT_PUBLIC_BUSINESS_NAME: "Env Business",
      }).businessName,
    ).toBe("Show Calf Co");

    expect(
      landingBrandingFrom(undefined, { NEXT_PUBLIC_BUSINESS_NAME: "Env Business" }).businessName,
    ).toBe("Env Business");

    expect(
      landingBrandingFrom(undefined, { NEXT_PUBLIC_BUSINESS_NAME: "   " }).businessName,
    ).toBeUndefined();
  });

  it("passes configured landing words through, with defaults for blank ones", () => {
    const result = landingBrandingFrom(
      config({ landingHeadline: "New headline.", landingLocation: "  " }),
    );

    expect(result.landing.headline).toBe("New headline.");
    expect(result.landing.location).toBe(LANDING_DEFAULTS.location);
  });

  it("treats null columns as unset, as Postgres returns them for unfilled fields", () => {
    // Drizzle hands back null, not undefined, for every nullable column that
    // was never filled in. This used to throw inside the trim and send the
    // whole page to its defaults.
    const row = {
      id: ID,
      propertyId: PROPERTY,
      farmName: "Stored Farm",
      businessName: null,
      tagline: null,
      logoKey: null,
      landingRegion: null,
      landingHeadline: null,
      landingSummary: null,
      landingLocation: null,
    } as unknown as BrandingConfig;

    const result = landingBrandingFrom(row, { NEXT_PUBLIC_BUSINESS_NAME: "   " });

    expect(result.farmName).toBe("Stored Farm");
    expect(result.businessName).toBeUndefined();
    expect(result.landing).toEqual({
      region: LANDING_DEFAULTS.region,
      headline: LANDING_DEFAULTS.headline,
      summary: LANDING_DEFAULTS.summary,
      location: LANDING_DEFAULTS.location,
    });
  });

  it("treats non-string values in optional columns as unset", () => {
    const row = {
      ...config(),
      businessName: 42,
      landingRegion: { nope: true },
      landingHeadline: 7,
      landingSummary: false,
      landingLocation: null,
    } as unknown as BrandingConfig;

    const result = landingBrandingFrom(row, {});

    expect(result.businessName).toBeUndefined();
    expect(result.landing.region).toBe(LANDING_DEFAULTS.region);
    expect(result.landing.headline).toBe(LANDING_DEFAULTS.headline);
    expect(result.landing.summary).toBe(LANDING_DEFAULTS.summary);
  });

  it("shows saved landing text when the other columns are null", () => {
    // The saved text must reach the page: a row with ZZ Test words and null
    // everywhere else still resolves to those words, not to the defaults.
    const row = {
      ...config({ farmName: "ZZ Farm" }),
      businessName: null,
      landingRegion: "ZZ Test region",
      landingHeadline: "ZZ Test headline",
      landingSummary: "ZZ Test summary",
      landingLocation: "ZZ Test location",
    } as unknown as BrandingConfig;

    const result = landingBrandingFrom(row, {});

    expect(result.landing).toEqual({
      region: "ZZ Test region",
      headline: "ZZ Test headline",
      summary: "ZZ Test summary",
      location: "ZZ Test location",
    });
    expect(result.businessName).toBeUndefined();
  });
});
