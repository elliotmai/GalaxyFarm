import { describe, expect, it } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";

import {
  eligible,
  isLogKind,
  LOG_KINDS,
  singleAnimal,
  startFrom,
  TILES,
} from "@/app/(admin)/admin/log/_components/log-kinds";

/**
 * The three kinds added for sales, deaths and fertility tests: which animals
 * each one can be written against, and that the query contract other screens
 * link with (`?kind=sale&animals=…`) still opens on the right step.
 */

const COW = "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid;
const BULL = "01ARZ3NDEKTSV4RRFFQ69G5A02" as Ulid;
const HEN = "01ARZ3NDEKTSV4RRFFQ69G5A03" as Ulid;
const OWNED = "01ARZ3NDEKTSV4RRFFQ69G5A04" as Ulid;

function animal(over: Partial<Animal>): Animal {
  return {
    id: COW,
    propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FP1",
    species: "cattle",
    sex: "female",
    status: "active",
    ownership: "own",
    dobIsEstimate: false,
    safetyLevel: 1,
    photoKeys: [],
    tagNumber: "75",
    createdAt: new Date(),
    updatedAt: new Date(),
    ...over,
  } as Animal;
}

const cow = animal({});
const bull = animal({ id: BULL, sex: "male" });
const hen = animal({ id: HEN, species: "chicken" as Animal["species"], sex: "female" });
const customerCow = animal({ id: OWNED, ownership: "client", ownerId: BULL });

describe("sale, death and fertility kinds", () => {
  it("are kinds the Log can write, with a tile each", () => {
    for (const kind of ["sale", "death", "fertility"] as const) {
      expect(isLogKind(kind)).toBe(true);
      expect(LOG_KINDS).toContain(kind);
      expect(TILES.some((tile) => tile.kind === kind)).toBe(true);
    }
  });

  it("a sale is one animal to one buyer, so it takes one cow", () => {
    expect(singleAnimal("sale")).toBe(true);
    expect(singleAnimal("death")).toBe(false);
    expect(singleAnimal("fertility")).toBe(false);
  });

  it("a sale offers our cattle that are still here, and a customer's cow to transfer", () => {
    // Eli, 2026-12-07: a customer's cow still in her herd is transferred to her
    // new owner from the same step, not sold (see cattle-transfer.ts).
    expect(eligible("sale", cow)).toBe(true);
    expect(eligible("sale", animal({ status: "sold" }))).toBe(false);
    expect(eligible("sale", customerCow)).toBe(true);
    expect(
      eligible("sale", animal({ ownership: "client", ownerId: BULL, status: "departed" })),
    ).toBe(false);
    expect(eligible("sale", hen)).toBe(false);
  });

  it("a death can be recorded for anything still on the place", () => {
    expect(eligible("death", cow)).toBe(true);
    expect(eligible("death", hen)).toBe(true);
    expect(eligible("death", animal({ status: "deceased" }))).toBe(false);
  });

  it("a fertility test is for bulls only", () => {
    expect(eligible("fertility", bull)).toBe(true);
    expect(eligible("fertility", cow)).toBe(false);
    expect(eligible("fertility", hen)).toBe(false);
  });
});

describe("startFrom with the new kinds", () => {
  it("skips the first step for a sale of a cow from her page", () => {
    const start = startFrom({ kind: "sale", animals: COW }, [cow]);
    expect(start).toEqual({ kind: "sale", animalIds: [COW], step: 3 });
  });

  it("keeps a customer's cow still in her herd for the transfer step", () => {
    const start = startFrom({ kind: "sale", animals: OWNED }, [customerCow]);
    expect(start.step).toBe(3);
    expect(start.animalIds).toEqual([OWNED]);
  });

  it("drops an animal that cannot be sold or transferred, and opens on who", () => {
    const gone = animal({ id: OWNED, ownership: "client", ownerId: BULL, status: "departed" });
    const start = startFrom({ kind: "sale", animals: OWNED }, [gone]);
    expect(start.step).toBe(2);
    expect(start.animalIds).toEqual([]);
  });

  it("keeps only the first cow for a sale, as a calving does", () => {
    const other = animal({ id: "01ARZ3NDEKTSV4RRFFQ69G5A09" as Ulid });
    const start = startFrom({ kind: "sale", animals: `${COW},${other.id}` }, [cow, other]);
    expect(start.animalIds).toEqual([COW]);
  });

  it("a fertility test keeps every bull chosen", () => {
    const bull2 = animal({ id: "01ARZ3NDEKTSV4RRFFQ69G5A08" as Ulid, sex: "male" });
    const start = startFrom({ kind: "fertility", animals: `${BULL},${bull2.id}` }, [bull, bull2]);
    expect(start).toEqual({ kind: "fertility", animalIds: [BULL, bull2.id], step: 3 });
  });
});
