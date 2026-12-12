import { describe, expect, it } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";

import { cattleOwingOfficialTag, officialTagOwed } from "../src/domain/official-id.js";

/**
 * Who is owed an official eartag (CATTLE-R8, AI-R23; 9 CFR 86.4): intact
 * cattle 18 months or older, and anything shown at any age. Thin records owe
 * nothing, and a customer's cow that is not shown is her owner's to tag.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const NOW = new Date(2026, 11, 11, 9);

const cow = (over: Partial<Animal> = {}): Animal =>
  ({
    id: id(1),
    propertyId: id(0),
    createdAt: NOW,
    updatedAt: NOW,
    species: "cattle",
    name: "Juniper",
    sex: "female",
    dob: new Date(2024, 2, 1, 12),
    dobIsEstimate: false,
    status: "active",
    ownership: "own",
    safetyLevel: 1,
    photoKeys: [],
    ...over,
  }) as Animal;

describe("officialTagOwed", () => {
  it("is owed by an intact cow or bull of 18 months or more", () => {
    expect(officialTagOwed(cow(), NOW, false)).toBe("intact");
    expect(officialTagOwed(cow({ sex: "male" }), NOW, false)).toBe("intact");
  });

  it("is not owed under 18 months, and is from the month she turns it", () => {
    // Born 1 July 2025: 17 months on 11 December 2026.
    expect(officialTagOwed(cow({ dob: new Date(2025, 6, 1, 12) }), NOW, false)).toBeUndefined();
    // Born 1 June 2025: 18 months.
    expect(officialTagOwed(cow({ dob: new Date(2025, 5, 1, 12) }), NOW, false)).toBe("intact");
  });

  it("is not owed by a steer, unless he is shown", () => {
    const steer = cow({ sex: "steer" });

    expect(officialTagOwed(steer, NOW, false)).toBeUndefined();
    expect(officialTagOwed(steer, NOW, true)).toBe("shown");
  });

  it("is owed by a shown calf at any age", () => {
    expect(officialTagOwed(cow({ dob: new Date(2026, 3, 1, 12) }), NOW, true)).toBe("shown");
  });

  it("is settled once an official eartag is on file, whatever else is not", () => {
    const tagged = cow({ identifiers: [{ kind: "official_eartag", value: "840003123456789" }] });
    expect(officialTagOwed(tagged, NOW, true)).toBeUndefined();

    // A tattoo is not an official eartag.
    const tattooed = cow({ identifiers: [{ kind: "tattoo", value: "K12" }] });
    expect(officialTagOwed(tattooed, NOW, false)).toBe("intact");
  });

  it("asks nothing of a thin record, another species, or an animal that has gone", () => {
    expect(officialTagOwed(cow({ dob: undefined }), NOW, false)).toBeUndefined();
    expect(officialTagOwed(cow({ sex: "unknown" }), NOW, false)).toBeUndefined();
    expect(officialTagOwed(cow({ species: "horse" }), NOW, true)).toBeUndefined();
    expect(officialTagOwed(cow({ status: "sold" }), NOW, false)).toBeUndefined();
  });

  it("still asks it of a retired cow, who is on the place and can still be sold", () => {
    expect(officialTagOwed(cow({ status: "retired" }), NOW, false)).toBe("intact");
  });
});

describe("cattleOwingOfficialTag", () => {
  it("lists our own cattle and anything on the show string, and leaves a customer's cow off", () => {
    const ours = cow();
    const customers = cow({ id: id(2), ownership: "client", ownerId: id(9) });
    const customersShown = cow({ id: id(3), ownership: "client", ownerId: id(9), sex: "steer" });
    const calf = cow({ id: id(4), dob: new Date(2026, 3, 1, 12) });

    const owed = cattleOwingOfficialTag(
      [ours, customers, customersShown, calf],
      NOW,
      new Set([id(3)]),
    );

    expect(owed.map((entry) => [entry.animal.id, entry.reason])).toEqual([
      [id(1), "intact"],
      [id(3), "shown"],
    ]);
  });
});
