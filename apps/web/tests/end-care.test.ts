import { describe, expect, it } from "vitest";

import type { ChoreTemplate, FeedingPlan, Ulid } from "@galaxy-farm/core";

import { careOf, careWords } from "../lib/end-care.js";

/** PETS-R16 (Q15): what ends with an animal, and how the confirm sheet says it. */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const DOG = id(1);
const OTHER = id(2);

const chore = (n: number, over: Partial<ChoreTemplate>): ChoreTemplate =>
  ({ id: id(10 + n), active: true, ...over }) as ChoreTemplate;
const plan = (n: number, over: Partial<FeedingPlan>): FeedingPlan =>
  ({ id: id(20 + n), active: true, animalIds: [], flockIds: [], ...over }) as FeedingPlan;

describe("careOf", () => {
  it("finds her own running chores and the plans she is on, and nothing else", () => {
    const care = careOf(
      [DOG],
      [
        chore(1, { animalId: DOG }),
        chore(2, { animalId: DOG, active: false }),
        chore(3, { animalId: OTHER }),
        chore(4, { animalId: DOG, deletedAt: new Date() }),
        chore(5, {}),
      ],
      [
        plan(1, { animalIds: [DOG, OTHER] }),
        plan(2, { animalIds: [OTHER] }),
        plan(3, { animalIds: [DOG], active: false }),
      ],
    );
    expect(care.chores.map((held) => held.id)).toEqual([id(11)]);
    expect(care.plans.map((held) => held.id)).toEqual([id(21)]);
  });
});

describe("careWords", () => {
  it("counts each, and says nothing when there is nothing", () => {
    expect(careWords({ chores: [], plans: [] })).toBeUndefined();
    expect(careWords({ chores: [chore(1, {})], plans: [] })).toBe("1 chore");
    expect(careWords({ chores: [chore(1, {}), chore(2, {})], plans: [plan(1, {})] })).toBe(
      "2 chores and 1 feeding",
    );
  });
});
