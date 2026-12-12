import { describe, expect, it } from "vitest";

import {
  animalIdentifiersSchema,
  identifierKindsFor,
  identifierOf,
  officialTagHint,
  withIdentifier,
  type AnimalIdentifier,
} from "../src/entities/identifier.js";

/**
 * The numbers an animal is known by off the farm (CATTLE-R8): one of each
 * kind, a blank one is no identifier at all, and the only thing judged about
 * a number is the one slip that can be told from the number itself.
 */

const tag: AnimalIdentifier = { kind: "official_eartag", value: "840003123456789" };
const tattoo: AnimalIdentifier = { kind: "tattoo", value: "K12" };

describe("an animal's official numbers", () => {
  it("finds the one of a kind, and nothing when she has none", () => {
    expect(identifierOf({ identifiers: [tattoo, tag] }, "official_eartag")).toEqual(tag);
    expect(identifierOf({ identifiers: [tattoo] }, "official_eartag")).toBeUndefined();
    expect(identifierOf({}, "tattoo")).toBeUndefined();
  });

  it("adds a kind, in the same order whichever was typed first", () => {
    expect(withIdentifier([tattoo], tag)).toEqual([tag, tattoo]);
    expect(withIdentifier(undefined, tattoo)).toEqual([tattoo]);
  });

  it("changes the one that is there, never keeps two of a kind", () => {
    const next = withIdentifier([tag, tattoo], { kind: "official_eartag", value: " 64ABC1234 " });

    expect(next).toEqual([{ kind: "official_eartag", value: "64ABC1234" }, tattoo]);
  });

  it("keeps the day it was read off her, and drops it when it is cleared", () => {
    const read = new Date(2026, 11, 3, 12);
    const checked = withIdentifier([tag], { ...tag, checkedOn: read });
    expect(checked[0]?.checkedOn).toEqual(read);

    const unchecked = withIdentifier(checked, { ...tag, checkedOn: undefined });
    expect(unchecked).toEqual([tag]);
    expect("checkedOn" in (unchecked[0] ?? {})).toBe(false);
  });

  it("takes a kind off when its number is blanked", () => {
    expect(withIdentifier([tag, tattoo], { kind: "tattoo", value: "  " })).toEqual([tag]);
  });
});

describe("the identifiers a record accepts", () => {
  it("refuses two of one kind, and a number with nothing in it", () => {
    expect(
      animalIdentifiersSchema.safeParse([tag, { ...tag, value: "840003123456780" }]).success,
    ).toBe(false);
    expect(animalIdentifiersSchema.safeParse([{ kind: "tattoo", value: "   " }]).success).toBe(
      false,
    );
  });

  it("reads the checked day back as a date", () => {
    const parsed = animalIdentifiersSchema.parse([
      { ...tag, checkedOn: "2026-12-03T18:00:00.000Z" },
    ]);

    expect(parsed[0]?.checkedOn).toBeInstanceOf(Date);
  });
});

describe("the hint on an official eartag number", () => {
  it("says when an 840 number is short or long, spaces and dashes aside", () => {
    expect(officialTagHint("840003123456789")).toBeUndefined();
    expect(officialTagHint("840 003 123 456 789")).toBeUndefined();
    expect(officialTagHint("840-003-123-456-78")).toBe("An 840 tag has 15 digits. This has 14.");
    expect(officialTagHint("8400031234567891")).toBe("An 840 tag has 15 digits. This has 16.");
  });

  it("leaves a metal tag and anything else alone", () => {
    expect(officialTagHint("64ABC1234")).toBeUndefined();
    expect(officialTagHint("")).toBeUndefined();
    expect(officialTagHint("840 ABC")).toBeUndefined();
  });
});

describe("the kinds a species is asked for (PETS-R2)", () => {
  it("asks a dog or a cat for a microchip, a rabies tag and a license", () => {
    expect(identifierKindsFor("dog")).toEqual(["microchip", "rabies_tag", "license"]);
    expect(identifierKindsFor("cat")).toEqual(["microchip", "rabies_tag", "license"]);
  });

  it("asks a reptile for a microchip only", () => {
    expect(identifierKindsFor("reptile")).toEqual(["microchip"]);
  });

  it("asks everything else for the livestock three, as before", () => {
    expect(identifierKindsFor("cattle")).toEqual(["official_eartag", "calfhood_tag", "tattoo"]);
    expect(identifierKindsFor("goat")).toEqual(["official_eartag", "calfhood_tag", "tattoo"]);
  });

  it("keeps a pet's numbers on the record, in the order they are offered", () => {
    const list = withIdentifier([{ kind: "rabies_tag", value: "48213" }], {
      kind: "microchip",
      value: "985112003456789",
    });

    expect(list.map((entry) => entry.kind)).toEqual(["microchip", "rabies_tag"]);
    expect(animalIdentifiersSchema.safeParse(list).success).toBe(true);
  });
});
