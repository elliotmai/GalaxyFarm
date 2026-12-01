import { describe, expect, it } from "vitest";

import { fullName, ownedName, splitFullName, surnameOf } from "../src/index.js";

/**
 * Customers' cattle go by the owner's last name (Eli, 2026-12-01): "I need to
 * catch the Waller 52 cow, the Haney blue tagged cow, and Morrison's horned
 * heifer." Not every cow is tagged.
 */

describe("owners' names", () => {
  it("splits a typed name into first and last, one word as a last name", () => {
    expect(splitFullName("Bob Waller")).toEqual({ firstName: "Bob", lastName: "Waller" });
    expect(splitFullName(" Mary Ann  Haney ")).toEqual({
      firstName: "Mary Ann",
      lastName: "Haney",
    });
    expect(splitFullName("Morrison")).toEqual({ lastName: "Morrison" });
    expect(splitFullName("  ")).toEqual({});
  });

  it("uses the last name when there is one, else the name's last word", () => {
    expect(surnameOf({ name: "Waller Farms", lastName: "Waller" })).toBe("Waller");
    expect(surnameOf({ name: "Jim Haney" })).toBe("Haney");
  });

  it("joins first and last, either alone", () => {
    expect(fullName("Bob", "Waller")).toBe("Bob Waller");
    expect(fullName("", "Waller")).toBe("Waller");
  });
});

describe("ownedName", () => {
  const client = { ownership: "client" as const };

  it("puts the owner's last name before what she goes by", () => {
    expect(ownedName({ ...client, tagNumber: "52" }, "Waller")).toBe("Waller 52");
    expect(ownedName({ ...client, tagColor: "blue" }, "Haney")).toBe("Haney blue tag");
    expect(ownedName({ ...client, name: "horned heifer" }, "Morrison")).toBe(
      "Morrison horned heifer",
    );
    expect(ownedName({ ...client }, "Morrison")).toBe("Morrison cow");
  });

  it("leaves our own cattle, and an owner not on file, as Name Tag", () => {
    expect(ownedName({ ownership: "own", name: "Andromeda", tagNumber: "6001A" }, "Waller")).toBe(
      "Andromeda 6001A",
    );
    expect(ownedName({ ...client, tagNumber: "52" }, undefined)).toBe("52");
  });
});
