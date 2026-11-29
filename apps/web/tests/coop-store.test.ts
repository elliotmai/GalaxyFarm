import { describe, expect, it } from "vitest";

import { coopConfig, coopServes } from "@/lib/coop-store";

/** Where the coop readers are read from (spec §5.4 "Coop readers"). */

describe("coopConfig", () => {
  it("is off without a Postgres connection string", () => {
    expect(coopConfig({})).toBeUndefined();
    expect(coopConfig({ HIVE_COOP_DATABASE_URL: "  " })).toBeUndefined();
    expect(coopConfig({ HIVE_COOP_DATABASE_URL: "https://hive.example" })).toBeUndefined();
  });

  it("reads the login and the optional property", () => {
    expect(coopConfig({ HIVE_COOP_DATABASE_URL: " postgres://u:p@h:6543/db " })).toEqual({
      url: "postgres://u:p@h:6543/db",
      propertyId: undefined,
    });
    expect(
      coopConfig({ HIVE_COOP_DATABASE_URL: "postgresql://u:p@h/db", HIVE_COOP_PROPERTY_ID: "P1" }),
    ).toEqual({ url: "postgresql://u:p@h/db", propertyId: "P1" });
  });
});

describe("coopServes", () => {
  it("serves every property unless one is named", () => {
    expect(coopServes({ url: "postgres://x", propertyId: undefined }, "P2")).toBe(true);
    expect(coopServes({ url: "postgres://x", propertyId: "P1" }, "P1")).toBe(true);
    expect(coopServes({ url: "postgres://x", propertyId: "P1" }, "P2")).toBe(false);
  });
});
