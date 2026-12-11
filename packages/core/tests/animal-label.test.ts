import { describe, expect, it } from "vitest";

import { labelerFor, type Animal, type Ulid } from "../src/index.js";

/**
 * One label for every cattle list (decision 68): ours by Name Tag, a
 * customer's by her owner's last name and what she goes by. Names are made up.
 */

const WALLER = "01KDVDNA00K7VF2PAYH5SD1M8A" as Ulid;
const contacts = [{ id: WALLER, name: "Bob Waller", lastName: "Waller", firstName: "Bob" }];
const label = labelerFor(contacts);

const ours = (fields: Partial<Animal>) =>
  ({ ownership: "own", ...fields }) as Parameters<typeof label>[0];
const theirs = (fields: Partial<Animal>) =>
  ({ ownership: "client", ownerId: WALLER, ...fields }) as Parameters<typeof label>[0];

describe("the cattle label", () => {
  it("names ours by Name Tag, and by whichever of name and tag they have", () => {
    expect(label(ours({ name: "Andromeda", tagNumber: "6001A" }))).toBe("Andromeda 6001A");
    expect(label(ours({ name: "Andromeda" }))).toBe("Andromeda");
    expect(label(ours({ tagNumber: "6001A" }))).toBe("6001A");
    expect(label(ours({}))).toBe("Unnamed");
  });

  it("gives a customer's cow her owner's last name before her name and tag", () => {
    expect(label(theirs({ name: "Longhorn", tagNumber: "106J" }))).toBe("Waller Longhorn 106J");
    expect(label(theirs({ tagNumber: "52" }))).toBe("Waller 52");
    expect(label(theirs({ name: "Longhorn" }))).toBe("Waller Longhorn");
    expect(label(theirs({ tagNumber: "75", tagColor: "green" }))).toBe("Waller Green 75");
  });

  it("falls back to her owner's last name and how she looks when she has neither name nor tag", () => {
    expect(label(theirs({ tagColor: "blue" }))).toBe("Waller blue tag");
    expect(label(theirs({ color: "Red", marks: "Horned" }))).toBe("Waller Red Horned");
    expect(label(theirs({}))).toBe("Waller cow");
  });

  it("drops the owner's name in a list already headed by that owner", () => {
    const headed = { headed: true };
    expect(label(theirs({ tagNumber: "75", tagColor: "green" }), headed)).toBe("Green 75");
    expect(label(theirs({ name: "Longhorn", tagNumber: "106J" }), headed)).toBe("Longhorn 106J");
    expect(label(theirs({}), headed)).toBe("Unnamed");
    expect(label(ours({ name: "Andromeda", tagNumber: "6001A" }), headed)).toBe(
      "Andromeda 6001A",
    );
  });

  it("says whose a picked name is, unless the pick already says it", () => {
    expect(label(theirs({ breed: "Brahman", horns: "horned", nameParts: ["horns", "breed"] }))).toBe(
      "Waller Horned Brahman",
    );
    expect(
      label(theirs({ breed: "Longhorn", nameParts: ["breed", "ownerFirst"] })),
    ).toBe("Bob's Longhorn");
    expect(label(theirs({ breed: "Longhorn", nameParts: ["breed", "ownerFirst"] }), { headed: true })).toBe(
      "Longhorn",
    );
  });

  it("leaves the owner off when her owner is not on file", () => {
    expect(
      labelerFor([])(
        { ownership: "client", ownerId: WALLER, tagNumber: "52", tagColor: "green" } as Parameters<
          typeof label
        >[0],
      ),
    ).toBe("Green 52");
  });
});
