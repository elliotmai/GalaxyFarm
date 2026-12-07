import { describe, expect, it } from "vitest";

import {
  animalNoteSchema,
  animalSchema,
  herdClash,
  herdKey,
  needsColor,
  notesFor,
  ownedName,
  ownershipChangeSchema,
  type Ulid,
} from "../src/index.js";

/**
 * Owner herds (Eli, 2026-12-01): within one owner's herd no two animals share
 * tag color, tag number, color and marks. Color is required. The ZNT
 * cattle are where the cases come from: two black Haney cows with green tags
 * told apart by number, Petty's two untagged Herefords, NWISD's roan.
 */

const WALLER = "01KDVDNA00K7VF2PAYH5SD1M8A" as Ulid;
const HANEY = "01KDVDNA00K7VF2PAYH5SD1M8B" as Ulid;
const PROPERTY = "01KDVDNA00K7VF2PAYH5SD1M8W" as Ulid;

let next = 0;
function cow(fields: Record<string, unknown>) {
  next += 1;
  return {
    id: `01KDVDNA00K7VF2PAYH5SD1M${String(next).padStart(2, "0")}` as Ulid,
    ownership: "client" as const,
    deletedAt: undefined,
    ...fields,
  } as Parameters<typeof herdKey>[0] & { id: Ulid; deletedAt: undefined };
}

describe("the herd key", () => {
  it("ignores case and spacing, and counts blank as a value", () => {
    expect(
      herdKey(cow({ ownerId: WALLER, tagColor: "green", tagNumber: " 58 ", color: "Black" })),
    ).toBe(herdKey(cow({ ownerId: WALLER, tagColor: "green", tagNumber: "58", color: "black " })));
  });

  it("finds the cow already in the herd", () => {
    const herd = [cow({ ownerId: HANEY, tagColor: "green", tagNumber: "58", color: "Black" })];
    const again = {
      ownership: "client" as const,
      ownerId: HANEY,
      tagColor: "green" as const,
      tagNumber: "58",
      color: "black",
    };
    expect(herdClash(again, herd)).toBe(herd[0]);
  });

  it("does not refuse a cow with no tag, even one of a color already in the herd", () => {
    const herd = [cow({ ownerId: WALLER, tagNumber: "52", tagColor: "green", color: "Red" })];
    expect(
      herdClash({ ownership: "client", ownerId: WALLER, color: "Red", tagNumber: " " }, herd),
    ).toBeUndefined();
    const untagged = [cow({ ownerId: WALLER, color: "Red" })];
    expect(
      herdClash({ ownership: "client", ownerId: WALLER, color: "Red" }, untagged),
    ).toBeUndefined();
  });

  it("lets look-alikes in when the number or marks differ", () => {
    const herd = [cow({ ownerId: HANEY, tagColor: "green", tagNumber: "58", color: "Black" })];
    expect(
      herdClash(
        { ownership: "client", ownerId: HANEY, tagColor: "green", tagNumber: "60", color: "Black" },
        herd,
      ),
    ).toBeUndefined();
    const untagged = [cow({ ownerId: WALLER, color: "Red, white face" })];
    expect(
      herdClash(
        { ownership: "client", ownerId: WALLER, color: "Red, white face", marks: "Horned" },
        untagged,
      ),
    ).toBeUndefined();
  });

  it("keeps herds apart: the same tag in two owners' herds is fine", () => {
    const herd = [cow({ ownerId: WALLER, tagNumber: "52", color: "Red" })];
    expect(
      herdClash({ ownership: "client", ownerId: HANEY, tagNumber: "52", color: "Red" }, herd),
    ).toBeUndefined();
    expect(herdClash({ ownership: "own", tagNumber: "52", color: "Red" }, herd)).toBeUndefined();
  });

  it("does not clash with herself, the deleted, or cows from before color was required", () => {
    const her = cow({ ownerId: WALLER, tagNumber: "52", color: "Red" });
    expect(
      herdClash(
        { ownership: "client", ownerId: WALLER, tagNumber: "52", color: "Red" },
        [her],
        her.id,
      ),
    ).toBeUndefined();
    const gone = {
      ...cow({ ownerId: WALLER, tagNumber: "52", color: "Red" }),
      deletedAt: new Date(),
    };
    expect(
      herdClash({ ownership: "client", ownerId: WALLER, tagNumber: "52", color: "Red" }, [
        gone as never,
      ]),
    ).toBeUndefined();
    const old = cow({ ownerId: WALLER, tagNumber: "52" });
    expect(needsColor(old)).toBe(true);
    expect(
      herdClash({ ownership: "client", ownerId: WALLER, tagNumber: "52", color: "Red" }, [old]),
    ).toBeUndefined();
  });
});

describe("an untagged cow", () => {
  const base = {
    id: PROPERTY,
    propertyId: PROPERTY,
    createdAt: new Date(),
    updatedAt: new Date(),
    species: "cattle",
    sex: "female",
    dobIsEstimate: false,
    status: "active",
    ownership: "client",
    ownerId: WALLER,
    safetyLevel: 2,
    photoKeys: [],
  };

  it("is findable by her color alone", () => {
    expect(animalSchema.safeParse({ ...base, color: "Roan" }).success).toBe(true);
    expect(animalSchema.safeParse(base).success).toBe(false);
  });

  it("goes by her owner and how she looks", () => {
    expect(ownedName({ ownership: "client", color: "Roan" }, "NWISD")).toBe("NWISD Roan");
    expect(ownedName({ ownership: "client", color: "Red", marks: "Horned" }, "Morrison")).toBe(
      "Morrison Red Horned",
    );
    // The color is used as typed, with no lowercasing.
    expect(ownedName({ ownership: "client", color: "ZZ Buckskin" }, "ZZ Test")).toBe(
      "ZZ Test ZZ Buckskin",
    );
  });
});

describe("notes and moves", () => {
  const record = {
    id: PROPERTY,
    propertyId: PROPERTY,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  it("a note is about at least one animal, and lists newest first", () => {
    expect(
      animalNoteSchema.safeParse({
        ...record,
        animalIds: [],
        notedOn: new Date(),
        body: "Thin",
        sharedWithOwner: false,
      }).success,
    ).toBe(false);
    const older = { animalIds: [WALLER], notedOn: new Date("2026-11-01"), deletedAt: undefined };
    const newer = {
      animalIds: [WALLER, HANEY],
      notedOn: new Date("2026-11-20"),
      deletedAt: undefined,
    };
    expect(notesFor([older, newer], WALLER)).toEqual([newer, older]);
    expect(notesFor([older, newer], HANEY)).toEqual([newer]);
  });

  it("a move has to change the owner", () => {
    const move = { ...record, animalId: WALLER, changedOn: new Date(), reason: "sold" };
    expect(
      ownershipChangeSchema.safeParse({ ...move, fromOwnerId: WALLER, toOwnerId: HANEY }).success,
    ).toBe(true);
    expect(
      ownershipChangeSchema.safeParse({ ...move, fromOwnerId: WALLER, toOwnerId: WALLER }).success,
    ).toBe(false);
  });
});
