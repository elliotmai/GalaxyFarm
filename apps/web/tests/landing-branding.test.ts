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
});
