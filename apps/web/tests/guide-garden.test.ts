import { describe, expect, it } from "vitest";

import type { Ulid, Zone } from "@galaxy-farm/core";
import type { Bed, Crop, Planting, SeedInventory, Variety } from "@galaxy-farm/module-garden";

import {
  quantityLabel,
  seedAmount,
  seedByVariety,
} from "@/app/(admin)/admin/garden/_components/labels";
import { guideGarden, guideZonesFrom } from "@/lib/guide-composition";

/** The garden in the sitter's guide (GARDEN-R17), and the units and seed counts of step 14. */

const NOW = new Date("2026-06-15T12:00:00Z");
const base = { propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid, createdAt: NOW, updatedAt: NOW };
const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5G${String(n).padStart(2, "0")}` as Ulid;

const GARDEN = {
  ...base,
  id: id(1),
  name: "Kitchen garden",
  type: "garden_area",
  indoor: false,
  baselineSafetyLevel: 1,
  waterSourceIds: [],
  resting: false,
  active: true,
  customInstructions: "Shut the gate; the hose stays coiled.",
} as Zone;
const PEN = {
  ...GARDEN,
  id: id(2),
  name: "Test Pen",
  type: "pen",
  customInstructions: "Mind the latch",
} as Zone;
const NORTH = {
  ...base,
  id: id(3),
  zoneId: GARDEN.id,
  name: "North bed",
  type: "raised_bed",
  active: true,
} as Bed;
const SOUTH = { ...NORTH, id: id(4), name: "South bed" } as Bed;
const TOMATO = { ...base, id: id(10), name: "Tomato" } as Crop;
const LETTUCE = { ...base, id: id(11), name: "Lettuce" } as Crop;
const RED = { ...base, id: id(20), cropId: TOMATO.id, name: "Test Red" } as Variety;
const LEAF = { ...base, id: id(21), cropId: LETTUCE.id, name: "Test Leaf" } as Variety;
const planting = (n: number, bed: Bed, variety: Variety, status: Planting["status"]) =>
  ({
    ...base,
    id: id(30 + n),
    bedId: bed.id,
    varietyId: variety.id,
    method: "direct_sow",
    status,
  }) as Planting;

describe("guideGarden", () => {
  it("says what to water by bed, what to pick, and the garden's own note", () => {
    const garden = guideGarden(
      [NORTH, SOUTH],
      [
        planting(1, NORTH, RED, "growing"),
        planting(2, NORTH, LEAF, "harvesting"),
        planting(3, SOUTH, RED, "finished"),
        planting(4, SOUTH, LEAF, "planned"),
      ],
      [RED, LEAF],
      [TOMATO, LETTUCE],
      [GARDEN, PEN],
    );
    expect(garden).toEqual({
      water: ["North bed: lettuce and tomato"],
      pick: ["Lettuce, North bed"],
      notes: ["Shut the gate; the hose stays coiled."],
    });
  });

  it("is undefined when nothing grows and nothing is written", () => {
    expect(
      guideGarden([NORTH], [], [RED], [TOMATO], [{ ...GARDEN, customInstructions: undefined }]),
    ).toBeUndefined();
  });

  it("keeps the garden's note out of the pens when the guide has a garden section", () => {
    const names = (withGarden: boolean) =>
      guideZonesFrom([GARDEN, PEN], [], [], NOW, withGarden).map((zone) => zone.name);
    expect(names(false)).toEqual(["Kitchen garden", "Test Pen"]);
    expect(names(true)).toEqual(["Test Pen"]);
  });
});

describe("harvest units and seed amounts", () => {
  it("pluralizes the new units the way they are said", () => {
    expect(quantityLabel(2, "bushel")).toBe("2 bushels");
    expect(quantityLabel(3, "bunch")).toBe("3 bunches");
    expect(quantityLabel(2, "dozen")).toBe("2 dozen");
    expect(quantityLabel(1, "gallon")).toBe("1 gallon");
    expect(quantityLabel(4, "lb")).toBe("4 lb");
  });

  it("adds a plant's seed within a unit, never across one", () => {
    const packet = {
      ...base,
      id: id(40),
      varietyId: RED.id,
      quantity: 1,
      unit: "packet",
    } as SeedInventory;
    const seed = [
      packet,
      { ...packet, id: id(41), quantity: 2 },
      { ...packet, id: id(42), quantity: 20, unit: "gram" },
      { ...packet, id: id(43), varietyId: LEAF.id, quantity: undefined },
    ] as SeedInventory[];
    const lots = seedByVariety(seed);
    expect(lots.map((lot) => lot.entries.length)).toEqual([3, 1]);
    expect(seedAmount(lots[0]?.entries ?? [])).toBe("3 packets, 20 grams");
    expect(seedAmount(lots[1]?.entries ?? [])).toBe("amount not counted");
  });
});

describe("a garden zone with an animal in it", () => {
  it("stays in the pens, so the animal is not lost from the guide", () => {
    const goat = {
      ...base,
      id: id(60),
      name: "Test Goat",
      species: "goat",
      status: "active",
      safetyLevel: 1,
    } as unknown as Parameters<typeof guideZonesFrom>[2][number];
    const placed = {
      ...base,
      id: id(61),
      animalId: goat.id,
      zoneId: GARDEN.id,
      periodFrom: new Date("2026-01-01T00:00:00Z"),
      slot: "primary",
    } as unknown as Parameters<typeof guideZonesFrom>[1][number];
    const zones = guideZonesFrom([GARDEN, PEN], [placed], [goat], NOW, true);
    expect(zones.map((zone) => zone.name)).toContain("Kitchen garden");
  });
});

describe("trays and repeated notes", () => {
  it("waters trays hardening off and says a repeated note once", () => {
    const tray = { ...planting(9, NORTH, RED, "hardening"), bedId: undefined } as Planting;
    const garden = guideGarden(
      [NORTH],
      [tray],
      [RED],
      [TOMATO],
      [GARDEN, { ...GARDEN, id: id(5), name: "Back garden" } as Zone],
    );
    expect(garden?.water).toEqual(["Trays hardening off outside: tomato"]);
    expect(garden?.notes).toEqual(["Shut the gate; the hose stays coiled."]);
  });
});

describe("the garden note with an animal in the garden", () => {
  it("prints under the Garden section only", () => {
    const hen = {
      ...base,
      id: id(70),
      name: "Test Hen",
      species: "chicken",
      status: "active",
      safetyLevel: 1,
    } as unknown as Parameters<typeof guideZonesFrom>[2][number];
    const placed = {
      ...base,
      id: id(71),
      animalId: hen.id,
      zoneId: GARDEN.id,
      periodFrom: new Date("2026-01-01T00:00:00Z"),
      slot: "primary",
    } as unknown as Parameters<typeof guideZonesFrom>[1][number];
    const garden = guideZonesFrom([GARDEN], [placed], [hen], NOW, true)[0];
    expect(garden?.customInstructions).toBeUndefined();
    expect(guideZonesFrom([GARDEN], [placed], [hen], NOW, false)[0]?.customInstructions).toBe(
      GARDEN.customInstructions,
    );
  });
});
