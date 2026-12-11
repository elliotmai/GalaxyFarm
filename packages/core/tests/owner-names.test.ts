import { describe, expect, it } from "vitest";

import {
  fullName,
  normalNameParts,
  ownedName,
  ownerNamesOf,
  splitFullName,
  surnameOf,
  type Ulid,
} from "../src/index.js";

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

  it("calls a tagged customer cow by her tag color and number by default", () => {
    expect(ownedName({ ...client, tagNumber: "75", tagColor: "green" }, "Waller")).toBe(
      "Waller Green 75",
    );
  });

  it("puts the owner's last name first when the tag color is not on file", () => {
    expect(ownedName({ ...client, tagNumber: "52" }, "Waller")).toBe("Waller 52");
  });

  it("puts the owner's last name before an untagged cow's look", () => {
    expect(ownedName({ ...client, tagColor: "blue" }, "Haney")).toBe("Haney blue tag");
    expect(ownedName({ ...client, name: "horned heifer" }, "Morrison")).toBe(
      "Morrison horned heifer",
    );
    expect(ownedName({ ...client }, "Morrison")).toBe("Morrison cow");
    expect(ownedName({ ...client, color: "black", horns: "horned" }, "Morrison")).toBe(
      "Morrison black horned",
    );
  });

  it("says a business by its whole company name, and gives no first name for it", () => {
    const farm = ownerNamesOf({
      id: "01KDVDNA00K7VF2PAYH5SD1M8B" as Ulid,
      name: "Waller Farms",
      company: "Waller Farms",
    });
    expect(farm).toEqual({ last: "Waller Farms" });
    expect(ownedName({ ...client, tagNumber: "52" }, farm)).toBe("Waller Farms 52");
    expect(
      ownedName({ ...client, tagNumber: "52", nameParts: ["ownerFirst", "tagNumber"] }, farm),
    ).toBe("Waller Farms 52");
  });

  it("leaves our own cattle, and an owner not on file, as Name Tag", () => {
    expect(ownedName({ ownership: "own", name: "Andromeda", tagNumber: "6001A" }, "Waller")).toBe(
      "Andromeda 6001A",
    );
    expect(ownedName({ ...client, tagNumber: "52" }, undefined)).toBe("52");
  });
});

describe("names picked per animal (Eli, 2026-12-03)", () => {
  const client = { ownership: "client" as const };
  const owner = { first: "Edwin", last: "Waller" };

  it("says what we call her even when her owner's tag says otherwise", () => {
    expect(
      ownedName(
        { ...client, name: "Paisley", callName: "Philly", tagNumber: "9", nameParts: ["callName"] },
        owner,
      ),
    ).toBe("Waller Philly");
    expect(
      ownedName(
        { ...client, name: "Paisley", callName: "Philly", tagNumber: "9", nameParts: ["callName"] },
        undefined,
      ),
    ).toBe("Philly");
  });

  it("builds the crew's names from the picked pieces, in saying order", () => {
    expect(
      ownedName(
        { ...client, breed: "Longhorn", nameParts: ["breed", "ownerFirst"] },
        {
          first: "Butch",
        },
      ),
    ).toBe("Butch's Longhorn");
    expect(
      ownedName(
        {
          ...client,
          tagNumber: "75",
          tagColor: "green",
          nameParts: ["ownerFirst", "tagColor", "tagNumber"],
        },
        owner,
      ),
    ).toBe("Edwin's Green 75");
    expect(
      ownedName(
        { ...client, horns: "horned", breed: "Brahman", nameParts: ["horns", "breed"] },
        owner,
      ),
    ).toBe("Waller Horned Brahman");
    expect(
      ownedName({ ...client, tagNumber: "52", nameParts: ["ownerLast", "tagNumber"] }, owner),
    ).toBe("Waller 52");
  });

  it("falls back to the default when the picked pieces say nothing", () => {
    expect(
      ownedName(
        { ...client, tagNumber: "75", tagColor: "green", nameParts: ["ownerFirst", "breed"] },
        owner,
      ),
    ).toBe("Waller Green 75");
    expect(ownedName({ ...client, tagColor: "blue", nameParts: ["tagColor"] }, owner)).toBe(
      "Waller Blue tag",
    );
  });

  it("drops unknown pieces and repeats", () => {
    expect(normalNameParts(["breed", "nonsense", "callName", "breed"])).toEqual([
      "callName",
      "breed",
    ]);
    expect(normalNameParts([])).toBeUndefined();
  });

  it("lets our own animals pick too, and leaves them alone otherwise", () => {
    expect(ownedName({ ownership: "own", name: "Cassiopeia", tagNumber: "12" }, undefined)).toBe(
      "Cassiopeia 12",
    );
    expect(
      ownedName(
        { ownership: "own", name: "Cassiopeia", tagNumber: "12", nameParts: ["name"] },
        undefined,
      ),
    ).toBe("Cassiopeia");
  });
});
