import { describe, expect, it } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";
import type { CalvingRecord, CattleProfile } from "@galaxy-farm/module-cattle";

import { adjustedWeightOf, weaningWords } from "../lib/adjusted-weight";

/** Both weights, labeled; the adjusted one from her dam's age (CATTLE-R10). */

const CALF = "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid;
const DAM = "01ARZ3NDEKTSV4RRFFQ69G5A02" as Ulid;
const birth = { date: new Date(2026, 2, 1), weightLb: 80 };
const weaning = { date: new Date(2026, 8, 22), weightLb: 580 }; // 205 days

const calf = { id: CALF, sex: "female" as const, dob: birth.date };
const dam = { id: DAM, dob: new Date(2024, 0, 15) } as Animal; // two at calving
const calving = { damId: DAM, calfAnimalId: CALF } as unknown as CalvingRecord;

describe("adjustedWeightOf", () => {
  it("finds her dam through the calving and adds for a two-year-old", () => {
    const result = adjustedWeightOf(calf, birth, weaning, {
      animals: [dam],
      profiles: [],
      calvings: [calving],
    });
    expect(result).toEqual({ kind: "adjusted", weightLb: 634, damAgeYears: 2 });
    expect(weaningWords(580, result)).toBe("205-d 580 lb unadj. · 634 lb adj., dam 2");
  });

  it("prefers the dam on her profile", () => {
    const profile = { animalId: CALF, dam: { kind: "animal", id: DAM } } as CattleProfile;
    expect(
      adjustedWeightOf(calf, birth, weaning, { animals: [dam], profiles: [profile], calvings: [] })
        .kind,
    ).toBe("adjusted");
  });

  it("says what it needs when the dam is not known", () => {
    const result = adjustedWeightOf(calf, birth, weaning, {
      animals: [],
      profiles: [],
      calvings: [],
    });
    expect(weaningWords(580, result)).toBe(
      "205-d 580 lb unadj. · Adjusted needs the dam's birth date",
    );
  });
});
