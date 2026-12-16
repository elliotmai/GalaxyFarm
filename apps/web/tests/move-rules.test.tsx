import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";

/**
 * Where the Log's move offers to put an animal (Eli, 2026-12-16): never an
 * area, a garden or the tub and chute; a coop only for poultry; the house
 * only for pets.
 */

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (record: unknown) => ({ ok: true, value: record }),
    update: async () => ({ ok: true, value: {} }),
  }),
}));

const { MoveDetails } = await import("../app/(admin)/admin/log/_components/move-details.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const zone = (n: number, name: string, type: string, indoor = false) => ({
  id: `01ARZ3NDEKTSV4RRFFQ69G5Z${String(n).padStart(2, "0")}`,
  name,
  type,
  indoor,
  active: true,
  resting: false,
});

const ZONES = [
  zone(1, "North Pasture", "pasture"),
  zone(2, "Pen 1", "pen"),
  zone(3, "Red Barn", "barn", true),
  zone(4, "Hen House", "coop", true),
  zone(5, "North End", "area"),
  zone(6, "Kitchen Garden", "garden_area"),
  zone(7, "Tub and chute", "working_facility"),
];

const animal = (n: number, species: string) =>
  ({
    id: `01ARZ3NDEKTSV4RRFFQ69G5D${String(n).padStart(2, "0")}`,
    propertyId: PROPERTY,
    species,
    name: species,
    sex: "female",
    status: "active",
    ownership: "own",
    safetyLevel: 1,
    photoKeys: [],
  }) as unknown as Animal;

const COW = animal(1, "cattle");
const HEN = animal(2, "chicken");
const DOG = animal(3, "dog");

beforeEach(() => {
  stored.current = { animals: [COW, HEN, DOG], zones: ZONES, zoneAssignments: [] };
});

function offered(animals: Animal[]): string[] {
  render(
    <MoveDetails
      propertyId={PROPERTY}
      actorId={ACTOR}
      kind="move"
      onKind={() => {}}
      animals={animals}
      onSaved={() => {}}
    />,
  );
  return ZONES.map((place) => place.name).filter(
    (name) => screen.queryByRole("button", { name: new RegExp(name) }) !== null,
  );
}

describe("where the move offers", () => {
  it("offers a cow her pastures, pens and barn, and nothing else", () => {
    expect(offered([COW])).toEqual(["North Pasture", "Pen 1", "Red Barn"]);
    expect(screen.queryByText("The house")).toBeNull();
  });

  it("offers a hen the coop", () => {
    expect(offered([HEN])).toContain("Hen House");
  });

  it("leaves the coop off when a hen moves with a cow", () => {
    expect(offered([HEN, COW])).not.toContain("Hen House");
  });

  it("offers a dog the house, and never the coop or the chute", () => {
    const names = offered([DOG]);
    expect(screen.getByRole("button", { name: /The house/ })).toBeTruthy();
    expect(names).not.toContain("Hen House");
    expect(names).not.toContain("Tub and chute");
  });
});
