import { describe, expect, it } from "vitest";

import { ownedName, type Animal, type Ulid } from "@galaxy-farm/core";
import type { CattleProfile } from "@galaxy-farm/module-cattle";

import { withEffectiveHorns } from "../lib/cattle-horns.js";

/**
 * One source for horns (the cattle profile's `hornStatus`). The old
 * `Animal.horns` is read only as a fallback, and the customer name built from
 * the animal ("Horned Brahman") has to see the profile's value.
 */

const OWNER = "01ARZ3NDEKTSV4RRFFQ69G5FO1" as Ulid;
const COW = "01ARZ3NDEKTSV4RRFFQ69G5FA1" as Ulid;
const OTHER = "01ARZ3NDEKTSV4RRFFQ69G5FA2" as Ulid;

function animal(id: Ulid, horns?: Animal["horns"]): Animal {
  return {
    id,
    species: "cattle",
    ownership: "client",
    ownerId: OWNER,
    status: "active",
    breed: "Brahman",
    nameParts: ["horns", "breed"],
    horns,
  } as unknown as Animal;
}

function profile(animalId: Ulid, hornStatus?: CattleProfile["hornStatus"]): CattleProfile {
  return { id: `P-${animalId}`, animalId, hornStatus } as unknown as CattleProfile;
}

describe("withEffectiveHorns", () => {
  it("takes the profile's horns over the old kernel field", () => {
    const [cow] = withEffectiveHorns([animal(COW, "polled")], [profile(COW, "horned")]);
    expect(cow?.horns).toBe("horned");
  });

  it("keeps the old field for an animal whose profile is silent", () => {
    const [cow] = withEffectiveHorns([animal(COW, "polled")], [profile(COW, undefined)]);
    expect(cow?.horns).toBe("polled");
  });

  it("leaves an animal with no profile exactly as it was", () => {
    const cow = animal(COW, "scurred");
    const [same] = withEffectiveHorns([cow], []);
    expect(same).toBe(cow);
  });

  it("does not change the stored animal", () => {
    const cow = animal(COW, "polled");
    withEffectiveHorns([cow], [profile(COW, "horned")]);
    expect(cow.horns).toBe("polled");
  });
});

describe("the customer name follows the profile", () => {
  it("names a horned cow 'Horned Brahman' once the horns are set on the profile", () => {
    const owner = { first: "Edwin", last: "Waller" };
    const [cow, other] = withEffectiveHorns(
      [animal(COW), animal(OTHER)],
      [profile(COW, "horned"), profile(OTHER, undefined)],
    );

    expect(ownedName(cow as Animal, owner)).toBe("Waller Horned Brahman");
    // A horn-less record with a name part for horns says nothing about horns.
    expect(ownedName(other as Animal, owner)).toBe("Waller Brahman");
  });
});
