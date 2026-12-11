import type { Ulid } from "@galaxy-farm/core";
import { describe, expect, it } from "vitest";

import { filterRows, groupRows, pickerRows } from "../app/(admin)/admin/cattle/_shared/bull-picker";
import type { BreederStraw } from "../lib/breeder-store";
import { parseSire } from "../lib/sires";

/**
 * The picker's rows and sections, without a browser (node environment). The
 * breeding log and the heat sheet both build their choices here, so the owner
 * rule, the section order and the value encoding are pinned once.
 */

const FARM_STRAW = "01ARZ3NDEKTSV4RRFFQ69G5FAV" as Ulid;
const CUSTOMER_STRAW = "01ARZ3NDEKTSV4RRFFQ69G5FAW" as Ulid;
const MONTEGO_STRAW = "01ARZ3NDEKTSV4RRFFQ69G5FAX" as Ulid;
const OWNER_A = "01ARZ3NDEKTSV4RRFFQ69G5FB0" as Ulid;
const OWNER_B = "01ARZ3NDEKTSV4RRFFQ69G5FB1" as Ulid;
const BULL = "01ARZ3NDEKTSV4RRFFQ69G5FB2" as Ulid;
const PAPERS = "01ARZ3NDEKTSV4RRFFQ69G5FB3" as Ulid;

const straws: BreederStraw[] = [
  { id: FARM_STRAW, sireName: "Waller Clean Up", strawsOnHand: 2, where: "Tank 1" },
  {
    id: CUSTOMER_STRAW,
    sireName: "Their Bull",
    strawsOnHand: 5,
    where: "Tank 2",
    ownerId: OWNER_B,
  },
  { id: MONTEGO_STRAW, sireName: "ZNT Montego Bay", strawsOnHand: 4, ownerId: OWNER_A },
];

describe("pickerRows, heat sheet (self-contained)", () => {
  it("lists a cow's own straws and the farm's, never another owner's", () => {
    const cow = { id: "c", label: "Waller 52", ownerId: OWNER_A, strawId: MONTEGO_STRAW };
    const rows = pickerRows({ cow, tank: straws, options: [] });

    expect(rows.map((row) => row.name)).toEqual(["ZNT Montego Bay", "Waller Clean Up"]);
    expect(rows.map((row) => row.section)).toEqual(["Planned", "Ours"]);
  });

  it("puts the planned straw first, and says whose and where each one is", () => {
    const cow = {
      id: "c",
      label: "Waller 52",
      ownerId: OWNER_B,
      ownerName: "Bob Waller",
      strawId: FARM_STRAW,
    };
    const rows = pickerRows({ cow, tank: straws, options: [] });

    // Her owner's straws are headed with the owner's name, never "Hers".
    expect(rows.map((row) => row.section)).toEqual(["Planned", "Bob Waller's straws"]);
    expect(rows[1]?.sub).toBe("Tank 2");
    expect(rows[1]?.end).toBe("5 left");
  });

  it("values are straw:<id>, the encoding the breeding log reads", () => {
    const cow = { id: "c", label: "Waller 52", ownerId: OWNER_A, strawId: MONTEGO_STRAW };
    const [first] = pickerRows({ cow, tank: straws, options: [] });

    expect(first?.value).toBe(`straw:${MONTEGO_STRAW}`);
    expect(parseSire(first?.value ?? "")).toEqual({ kind: "straw", id: MONTEGO_STRAW });
  });
});

describe("pickerRows, breeding log (embedded)", () => {
  const options = [
    {
      value: `straw:${FARM_STRAW}`,
      label: "Waller Clean Up",
      detail: "2 straws",
      group: "In the tank",
    },
    { value: `bull:${BULL}`, label: "Andromeda 6001A", detail: "6001A", group: "Bulls here" },
    { value: `external:${PAPERS}`, label: "Montego", detail: "ABS 14B", group: "On the papers" },
  ];

  it("applies no owner rule: with no cow, every straw it is given is offered", () => {
    const rows = pickerRows({ tank: straws, options: [] });

    // Hers first, then ours, as the heat sheet orders them; nobody is dropped.
    expect(rows.map((row) => row.name)).toEqual([
      "Their Bull",
      "ZNT Montego Bay",
      "Waller Clean Up",
    ]);
  });

  it("groups the options under the groups the caller gave, in order", () => {
    const rows = pickerRows({ tank: [], options });

    expect(groupRows(rows).map((group) => group.title)).toEqual([
      "In the tank",
      "Bulls here",
      "On the papers",
    ]);
  });

  it("round-trips every value through the sire encoding, and a typed name", () => {
    const rows = pickerRows({
      tank: [],
      options: [...options, { value: "Nichols", label: "Nichols" }],
    });

    expect(rows.map((row) => parseSire(row.value)?.kind)).toEqual([
      "straw",
      "bull",
      "external",
      "name",
    ]);
  });
});

describe("filterRows", () => {
  const rows = pickerRows({
    tank: [],
    options: [
      { value: `bull:${BULL}`, label: "Andromeda 6001A", detail: "6001A" },
      { value: `external:${PAPERS}`, label: "Montego", detail: "ABS 14B" },
    ],
  });

  it("needs every word typed, in any order, ignoring case", () => {
    expect(filterRows(rows, "ABS montego").map((row) => row.name)).toEqual(["Montego"]);
    expect(filterRows(rows, "  andromeda  ").map((row) => row.name)).toEqual(["Andromeda 6001A"]);
  });

  it("returns everything for a blank search, and nothing for a word nobody has", () => {
    expect(filterRows(rows, "   ")).toHaveLength(2);
    expect(filterRows(rows, "zzz")).toEqual([]);
  });
});
