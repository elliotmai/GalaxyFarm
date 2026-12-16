import { describe, expect, it } from "vitest";

import {
  cardMark,
  displayName,
  fullName,
  normalNameParts,
  ownedName,
  ownerNamesOf,
  splitFullName,
  surnameOf,
  taggedForOwner,
  type Animal,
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

describe("what marks her card (decision 80)", () => {
  const cow = { name: undefined, tagNumber: "75", tagColor: "green" as const };

  it("is her ear tag, in its color, when she goes by her tag", () => {
    expect(cardMark(cow)).toEqual({ by: "tag", number: "75", color: "green" });
    // Our own named cow keeps her tag on the card: "Andromeda 6001A" says both.
    expect(cardMark({ name: "Andromeda", tagNumber: "6001A", tagColor: "yellow" })).toEqual({
      by: "tag",
      number: "6001A",
      color: "yellow",
    });
    // Pieces that say the tag still go by the tag.
    expect(cardMark({ ...cow, nameParts: ["ownerFirst", "tagColor", "tagNumber"] })).toMatchObject({
      by: "tag",
      number: "75",
    });
  });

  it("always shows what the tag says, whatever she is called (Eli, 2026-12-16)", () => {
    // Tag says Paisley, we call her Philly.
    expect(
      cardMark({
        name: undefined,
        tagNumber: "Paisley",
        tagColor: "green",
        callName: "Philly",
        nameParts: ["callName"],
      }),
    ).toEqual({ by: "tag", number: "Paisley", color: "green" });
    // Tag says Cass, her name is Cassiopeia and her ID 601P.
    expect(
      cardMark({
        name: "Cassiopeia",
        registeredName: "GLXY Cassiopeia",
        tagNumber: "601P",
        tagSays: "Cass",
        tagColor: "yellow",
      }),
    ).toEqual({ by: "tag", number: "Cass", color: "yellow" });
  });

  it("titles a registered animal by registered name and ID, a commercial one by name", () => {
    expect(
      displayName({ name: "Cassiopeia", registeredName: "GLXY Cassiopeia", tagNumber: "601P" }),
    ).toBe("GLXY Cassiopeia 601P");
    expect(displayName({ name: "Andromeda", tagNumber: undefined })).toBe("Andromeda");
  });

  it("is her name when a name was picked and she has no tag text", () => {
    const cow = { name: undefined, tagNumber: undefined, tagColor: "green" as const };
    expect(
      cardMark({ ...cow, name: "Paisley", callName: "Philly", nameParts: ["callName"] }),
    ).toEqual({ by: "name", name: "Philly" });
    // Her own pieces only: whose she is belongs to the line, not to her.
    expect(cardMark({ ...cow, breed: "Longhorn", nameParts: ["ownerFirst", "breed"] })).toEqual({
      by: "name",
      name: "Longhorn",
    });
  });

  it("falls back to her tag when the pick says nothing", () => {
    // No breed on file, so "breed" names nothing; and an owner's name alone is no name.
    expect(cardMark({ ...cow, nameParts: ["breed"] })).toMatchObject({ by: "tag" });
    expect(cardMark({ ...cow, nameParts: ["ownerFirst"] })).toMatchObject({ by: "tag" });
  });

  it("is a name when she has no tag number, down to how she looks", () => {
    expect(cardMark({ name: "Juno", tagNumber: undefined, tagColor: undefined })).toEqual({
      by: "name",
      name: "Juno",
    });
    expect(cardMark({ name: undefined, tagNumber: undefined, tagColor: "blue" })).toEqual({
      by: "name",
      name: "blue tag",
    });
    expect(
      cardMark({ name: undefined, tagNumber: " ", tagColor: undefined, color: "Red" }),
    ).toEqual({ by: "name", name: "Red" });
    expect(cardMark({ name: undefined, tagNumber: undefined, tagColor: undefined })).toEqual({
      by: "name",
      name: "",
    });
  });

  it("goes by her color and what stands out about her with no tag, or a blank one", () => {
    // Eli, 2026-12-11: color, owner and notable marks. A blank tag's color is not her name.
    const blank = {
      name: undefined,
      tagNumber: undefined,
      tagColor: "blue" as const,
      color: "Red",
      marks: "white sock",
    };
    expect(cardMark(blank)).toEqual({ by: "name", name: "Red white sock" });
    expect(ownedName({ ...blank, ownership: "client" }, "Haney")).toBe("Haney Red white sock");
    expect(ownedName({ ...blank, tagColor: undefined, ownership: "own" }, undefined)).toBe(
      "Red white sock",
    );
    // Nothing about her looks on file: the blank tag's color is all there is to say.
    expect(
      ownedName({ ...blank, color: undefined, marks: undefined, ownership: "client" }, "Haney"),
    ).toBe("Haney blue tag");
  });

  it("leaves her tag out of her name when the pick says a tag she has no number for", () => {
    // The line reads "Philly Green tag"; the card's letter is Philly's.
    expect(
      cardMark({
        name: "Andromeda",
        callName: "Philly",
        tagNumber: undefined,
        tagColor: "green",
        nameParts: ["callName", "tagColor"],
      }),
    ).toEqual({ by: "name", name: "Philly" });
  });

  it("keeps a name of her own that ends like whose she is", () => {
    expect(
      cardMark({ ...cow, tagNumber: undefined, callName: "Moe's", nameParts: ["callName"] }),
    ).toEqual({
      by: "name",
      name: "Moe's",
    });
  });

  it("keeps the farm's own words off her owner's pages", () => {
    const hers = taggedForOwner({
      name: "Paisley",
      callName: "Philly",
      nameParts: ["callName"],
      tagNumber: "75",
      tagColor: "green",
    } as unknown as Animal);
    expect(hers.callName).toBeUndefined();
    expect(hers.nameParts).toBeUndefined();
    // With the farm's pick gone she goes by her tag, as her owner knows her.
    expect(cardMark(hers)).toEqual({ by: "tag", number: "75", color: "green" });
  });
});
