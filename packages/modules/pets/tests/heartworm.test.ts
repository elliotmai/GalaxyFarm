import { describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import { heartwormWarnings, type PetCareRecord } from "../src/index.js";

/** PETS-R10: warn on a stale heartworm test or a lapsed dose, and only then. */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const day = (month: number, date: number, year = 2026) =>
  new Date(Date.UTC(year, month - 1, date, 12));
const NOW = day(12, 13);
const dog = { species: "dog" } as const;
const cat = { species: "cat" } as const;

const dose = (on: Date, next?: Date): PetCareRecord => ({
  id: id(on.getUTCDate()),
  animalId: id(1),
  label: "Test Chew",
  performedOn: on,
  nextDueOn: next,
});

describe("heartwormWarnings", () => {
  it("says nothing with nothing on file", () => {
    expect(heartwormWarnings(dog, [], [], NOW)).toEqual([]);
  });

  it("warns on a dog's test over a year old, not on one inside the year", () => {
    expect(heartwormWarnings(dog, [day(1, 10)], [], NOW)).toEqual([]);
    expect(heartwormWarnings(dog, [day(12, 1, 2025)], [], NOW)).toEqual([
      { kind: "test_old", lastTestOn: day(12, 1, 2025) },
    ]);
    // The latest test is the one that counts.
    expect(heartwormWarnings(dog, [day(12, 1, 2025), day(6, 1)], [], NOW)).toEqual([]);
  });

  it("does not ask a cat for a yearly test", () => {
    expect(heartwormWarnings(cat, [day(1, 1, 2025)], [], NOW)).toEqual([]);
  });

  it("warns on a lapsed dose the day after it was due, for a dog or a cat", () => {
    expect(heartwormWarnings(dog, [], [dose(day(11, 13), day(12, 13))], NOW)).toEqual([]);
    expect(heartwormWarnings(cat, [], [dose(day(11, 11), day(12, 11))], NOW)).toEqual([
      { kind: "prevention_lapsed", dueOn: day(12, 11) },
    ]);
  });

  it("goes quiet once the next dose is given", () => {
    expect(
      heartwormWarnings(
        dog,
        [],
        [dose(day(11, 1), day(12, 1)), dose(day(12, 3), day(1, 3, 2027))],
        NOW,
      ),
    ).toEqual([]);
  });

  it("says nothing for a reptile", () => {
    expect(heartwormWarnings({ species: "reptile" }, [day(1, 1, 2024)], [], NOW)).toEqual([]);
  });
});
