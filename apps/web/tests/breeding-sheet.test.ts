import { describe, expect, it } from "vitest";

import type { Animal, Contact, Ulid } from "@galaxy-farm/core";
import type {
  BreedingGroup,
  BreedingRecord,
  GroupDropOff,
  SemenInventory,
} from "@galaxy-farm/module-cattle";

import {
  blankSheet,
  bullOf,
  bullRows,
  ourHerd,
  SPARE_ROWS,
} from "../app/(admin)/admin/cattle/group/_components/sheet";

/**
 * His breeding sheet, one per owner (AI-R17, spec decision 96): what a blank
 * one prints, and which cows wait for a bull to be read off a filled one.
 * Every name here is made up.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const OWNER = "01ARZ3NDEKTSV4RRFFQ69G5FC1" as Ulid;
const OTHER_OWNER = "01ARZ3NDEKTSV4RRFFQ69G5FC2" as Ulid;
const GROUP_ID = "01ARZ3NDEKTSV4RRFFQ69G5FG1" as Ulid;
const OTHER_GROUP = "01ARZ3NDEKTSV4RRFFQ69G5FG2" as Ulid;
const DROP = "01ARZ3NDEKTSV4RRFFQ69G5FD1" as Ulid;
const COW_7 = "01ARZ3NDEKTSV4RRFFQ69G5FA7" as Ulid;
const COW_52 = "01ARZ3NDEKTSV4RRFFQ69G5FA2" as Ulid;
const COW_BLANK = "01ARZ3NDEKTSV4RRFFQ69G5FA3" as Ulid;
const STRANGER = "01ARZ3NDEKTSV4RRFFQ69G5FA9" as Ulid;
const CALF = "01ARZ3NDEKTSV4RRFFQ69G5FAC" as Ulid;
const STRAW = "01ARZ3NDEKTSV4RRFFQ69G5FS1" as Ulid;

const base = {
  propertyId: PROPERTY,
  createdAt: new Date(2027, 1, 1),
  updatedAt: new Date(2027, 1, 1),
};

const owner = {
  ...base,
  id: OWNER,
  name: "Tess Marlow",
  lastName: "Marlow",
  phones: [{ label: "cell", number: "9405550142" }],
  emails: [],
  tags: [],
} as unknown as Contact;

// Monday, March 1, 2027: day 0.
const group = {
  ...base,
  id: GROUP_ID,
  name: "Spring round",
  startsOn: new Date(2027, 2, 1, 12),
  animalIds: [],
} as BreedingGroup;

function cow(id: Ulid, more: Partial<Animal>): Animal {
  return {
    ...base,
    id,
    species: "cattle",
    sex: "female",
    status: "boarding",
    ownership: "client",
    ownerId: OWNER,
    ...more,
  } as Animal;
}

const animals = [
  cow(COW_52, { tagNumber: "52", tagColor: "yellow", color: "red" }),
  cow(COW_7, { tagNumber: "7", tagColor: "yellow", color: "black", marks: "white face" }),
  cow(COW_BLANK, { color: "red", marks: "one horn" }),
  cow(STRANGER, { tagNumber: "9", tagColor: "green", ownerId: OTHER_OWNER }),
];

function drop(more: Partial<GroupDropOff> = {}): GroupDropOff {
  return {
    ...base,
    id: DROP,
    groupId: GROUP_ID,
    ownerId: OWNER,
    droppedOffOn: new Date(2027, 1, 27, 12),
    pickUpOn: new Date(2027, 2, 13, 12),
    animalIds: [COW_52, COW_7, COW_BLANK],
    expectedHead: 5,
    service: "full",
    cows: [{ animalId: COW_7, sireName: "Night Train", calfId: CALF }],
    ...more,
  } as GroupDropOff;
}

const contacts = [owner];
const sheetFor = (theDrop: GroupDropOff, theGroup: BreedingGroup = group) =>
  blankSheet({ group: theGroup, drop: theDrop, owner, animals, contacts });
const fact = (sheet: ReturnType<typeof sheetFor>, label: string) =>
  sheet.facts.find((entry) => entry.label === label)?.value;

describe("a blank breeding sheet", () => {
  it("is headed by the owner and the group, with the group's details", () => {
    const sheet = sheetFor(drop());

    expect(sheet.owner).toBe("Tess Marlow");
    expect(sheet.group).toBe("Spring round");
    expect(fact(sheet, "Phone")).toBe("(940) 555-0142");
    expect(fact(sheet, "Head")).toBe("5");
    expect(fact(sheet, "Service")).toBe("Everything here");
    expect(fact(sheet, "Drop-off")).toBe("Sat, Feb 27");
    expect(fact(sheet, "Pick-up")).toBe("Sat, Mar 13");
    expect(fact(sheet, "Heat watch")).toBe("from Wed, Mar 10");
    expect(fact(sheet, "Breed on heat")).toBe("Wed, Mar 10 to Fri, Mar 12");
  });

  it("has a column for each step of the protocol, dated from day 0", () => {
    expect(sheetFor(drop()).steps).toEqual([
      { key: "cidr_in", label: "CIDR in", day: "Mon, Mar 1", atHome: false },
      { key: "gnrh", label: "GnRH", day: "Mon, Mar 1", atHome: false },
      { key: "cidr_out", label: "CIDR out", day: "Mon, Mar 8", atHome: false },
      { key: "lutalyse", label: "Lutalyse", day: "Mon, Mar 8", atHome: false },
    ]);
  });

  it("marks the steps this owner does at home", () => {
    const sheet = sheetFor(drop({ service: "own_cidr" }));

    expect(sheet.steps.filter((step) => step.atHome).map((step) => step.key)).toEqual([
      "cidr_in",
      "gnrh",
    ]);
    expect(fact(sheet, "Service")).toBe("They do CIDRs, we pull them");
  });

  it("has a row per cow by tag, and says only what her name does not", () => {
    const rows = sheetFor(drop()).rows.filter((row) => row.cow !== undefined);

    // The one with no tag sorts first, on her color and marks (decision 71).
    expect(rows.map((row) => row.cow)).toEqual(["red one horn", "Yellow 7", "Yellow 52"]);
    expect(rows[0]).not.toHaveProperty("detail");
    // Her tag color is in her name already; her hide and marks are not.
    expect(rows[1]).toMatchObject({
      detail: "black, white face, calf at side",
      planned: "Night Train",
    });
    expect(rows[2]).toMatchObject({ detail: "red" });
    expect(rows[2]).not.toHaveProperty("planned");
  });

  it("prints her marks and her hide when her name only happens to hold the same letters", () => {
    const twins = [
      // "1" is inside "21", and her tag is red like her hide: neither is said yet.
      cow(COW_52, { tagNumber: "21", tagColor: "red", color: "red", marks: "1" }),
    ];
    const sheet = blankSheet({
      group,
      drop: drop({ animalIds: [COW_52], cows: [], expectedHead: 1 }),
      owner,
      animals: twins,
      contacts,
    });

    expect(sheet.rows[0]).toMatchObject({ cow: "Red 21", detail: "red, 1" });
  });

  it("lists every cow an owner brought once they have all gone home, with spare rows only", () => {
    const gone = new Date(2027, 2, 13, 12);
    const sheet = sheetFor(
      drop({
        pickedUpOn: gone,
        cows: [{ animalId: COW_52, pickedUpOn: gone }],
      }),
    );

    expect(sheet.rows.filter((row) => row.cow !== undefined)).toHaveLength(3);
    expect(sheet.rows.filter((row) => row.cow === undefined)).toHaveLength(SPARE_ROWS);
  });

  it("leaves a blank row for each head not identified yet, and spare ones after", () => {
    const sheet = sheetFor(drop());
    const blank = sheet.rows.filter((row) => row.cow === undefined);

    // Five head said, three identified.
    expect(blank).toHaveLength(2 + SPARE_ROWS);
    expect(new Set(sheet.rows.map((row) => row.id)).size).toBe(sheet.rows.length);
  });

  it("leaves off a cow who has gone home, and another owner's cow", () => {
    const sheet = sheetFor(
      drop({
        cows: [{ animalId: COW_52, pickedUpOn: new Date(2027, 2, 12, 12) }],
        animalIds: [COW_52, COW_7],
        expectedHead: 2,
      }),
    );

    expect(sheet.rows.filter((row) => row.cow !== undefined).map((row) => row.cow)).toEqual([
      "Yellow 7",
    ]);
  });

  it("prints the owner's note and the group's, in that order", () => {
    const sheet = sheetFor(drop({ notes: "Ring before pick-up" }), {
      ...group,
      notes: "North lot",
    });

    expect(sheet.note).toBe("Ring before pick-up\nNorth lot");
    expect(sheetFor(drop())).not.toHaveProperty("note");
  });

  it("says where and when for a breeding day at the owner's own farm", () => {
    const sheet = sheetFor(
      drop({
        service: "on_site",
        breedingOn: new Date(2027, 2, 11, 12),
        site: "the Marlow place",
      }),
    );

    expect(fact(sheet, "Breeding at their farm")).toBe("Thu, Mar 11, the Marlow place");
    expect(fact(sheet, "Drop-off")).toBeUndefined();
    expect(fact(sheet, "Pick-up")).toBeUndefined();
    expect(sheet.steps.every((step) => step.atHome)).toBe(true);
  });
});

describe("the sheet for the farm's own cows in the group", () => {
  const OUR_COW = "01ARZ3NDEKTSV4RRFFQ69G5FAH" as Ulid;
  const herd = [
    ...animals,
    cow(OUR_COW, { ownership: "own", ownerId: undefined, name: "Juniper", tagNumber: "14" }),
  ];
  const ourGroup = {
    ...group,
    animalIds: [OUR_COW],
    cows: [{ animalId: OUR_COW, sireName: "Night Train" }],
    notes: "North lot",
  } as BreedingGroup;

  it("is headed Our cows, with no owner's service, phone or drop-off", () => {
    const sheet = blankSheet({
      group: ourGroup,
      drop: ourHerd(ourGroup),
      owner: undefined,
      animals: herd,
      contacts,
    });

    expect(sheet.owner).toBe("Our cows");
    expect(sheet.facts.map((entry) => entry.label)).toEqual([
      "Head",
      "Heat watch",
      "Breed on heat",
    ]);
    expect(fact(sheet, "Head")).toBe("1");
    expect(sheet.steps.every((step) => !step.atHome)).toBe(true);
    expect(sheet.note).toBe("North lot");
  });

  it("has a row for each of ours in the group, with the bull planned on the group", () => {
    const sheet = blankSheet({
      group: ourGroup,
      drop: ourHerd(ourGroup),
      owner: undefined,
      animals: herd,
      contacts,
    });
    const named = sheet.rows.filter((row) => row.cow !== undefined);

    expect(named).toHaveLength(1);
    expect(named[0]?.cow).toContain("Juniper");
    expect(named[0]?.planned).toBe("Night Train");
    expect(sheet.rows).toHaveLength(1 + SPARE_ROWS);
  });
});

function breeding(id: string, damId: Ulid, more: Partial<BreedingRecord> = {}): BreedingRecord {
  return {
    ...base,
    id: id as Ulid,
    damId,
    method: "AI",
    date: new Date(2027, 2, 10, 7),
    groupId: GROUP_ID,
    ...more,
  } as BreedingRecord;
}

const straws = [{ id: STRAW, sireName: "Night Train" }] as Pick<
  SemenInventory,
  "id" | "sireName"
>[];

describe("the bulls to enter from a filled sheet", () => {
  it("lists the owner's cows bred in this group, by tag, with the bull on each", () => {
    const rows = bullRows({
      group,
      drop: drop(),
      animals,
      straws,
      breedings: [
        breeding("01ARZ3NDEKTSV4RRFFQ69G5FB1", COW_52),
        breeding("01ARZ3NDEKTSV4RRFFQ69G5FB2", COW_7, { sireName: "Night Train" }),
        // Bred in last year's group: not this sheet's.
        breeding("01ARZ3NDEKTSV4RRFFQ69G5FB3", COW_BLANK, { groupId: OTHER_GROUP }),
        // Another owner's cow in the same group: not this owner's sheet.
        breeding("01ARZ3NDEKTSV4RRFFQ69G5FB4", STRANGER, { sireName: "Somebody" }),
      ],
    });

    expect(rows.map((row) => [row.cow.id, row.bull])).toEqual([
      [COW_7, "Night Train"],
      [COW_52, undefined],
    ]);
  });

  it("reads the bull off the straw when the breeding names only the straw", () => {
    expect(bullOf({ semenInventoryId: STRAW }, straws)).toBe("Night Train");
    expect(bullOf({ sireName: "  ", semenInventoryId: STRAW }, straws)).toBe("Night Train");
    expect(bullOf({ sireName: "Typed In" }, straws)).toBe("Typed In");
    expect(bullOf({}, straws)).toBeUndefined();
  });

  it("goes by her latest breeding in the group when she was bred twice", () => {
    const [row] = bullRows({
      group,
      drop: drop(),
      animals,
      straws,
      breedings: [
        breeding("01ARZ3NDEKTSV4RRFFQ69G5FB5", COW_52, { sireName: "First Try" }),
        breeding("01ARZ3NDEKTSV4RRFFQ69G5FB6", COW_52, { date: new Date(2027, 2, 11, 7) }),
      ],
    });

    expect(row?.breeding.id).toBe("01ARZ3NDEKTSV4RRFFQ69G5FB6");
    expect(row?.bull).toBeUndefined();
  });
});
