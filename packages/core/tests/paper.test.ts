import { describe, expect, it } from "vitest";

import {
  animalPapersSchema,
  animalPaperSchema,
  crossesStateLine,
  defaultExpiry,
  paperCovers,
  paperEnd,
  stateFrom,
  stateName,
  travelPapersOf,
  withoutPaper,
  withPaper,
  type AnimalPaper,
  type Ulid,
} from "../src/index.js";

/**
 * The papers an animal travels on, and the states a trip is measured between
 * (CATTLE-R9, CATTLE-R31, SHOW-R7, SHOW-R23).
 */

const ID = "01ARZ3NDEKTSV4RRFFQ69G5P01" as Ulid;
const OTHER = "01ARZ3NDEKTSV4RRFFQ69G5P02" as Ulid;
const at = (month: number, day: number) => new Date(2026, month - 1, day, 12);

function cvi(over: Partial<AnimalPaper> = {}): AnimalPaper {
  return {
    id: ID,
    kind: "cvi",
    number: "TX-48211",
    issuedOn: at(12, 1),
    expiresOn: at(12, 31),
    ...over,
  };
}

describe("a paper", () => {
  it("is kept with its number, dates, vet and state", () => {
    const parsed = animalPaperSchema.parse({ ...cvi(), vet: " Dr. Reyes ", toState: "OK" });
    expect(parsed).toMatchObject({ number: "TX-48211", vet: "Dr. Reyes", toState: "OK" });
  });

  it("refuses a health paper with no certificate number, on the number", () => {
    const result = animalPaperSchema.safeParse({ id: ID, kind: "cvi", issuedOn: at(12, 1) });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["number"]);
  });

  it("takes a test with no number", () => {
    expect(
      animalPaperSchema.safeParse({ id: ID, kind: "tb_test", issuedOn: at(11, 3) }).success,
    ).toBe(true);
  });

  it("refuses a paper that runs out before it was written", () => {
    const result = animalPaperSchema.safeParse(cvi({ expiresOn: at(11, 30) }));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["expiresOn"]);
  });

  it("refuses a state that is not one", () => {
    expect(animalPaperSchema.safeParse({ ...cvi(), toState: "ZZ" }).success).toBe(false);
  });

  it("refuses the same paper listed twice", () => {
    expect(animalPapersSchema.safeParse([cvi(), cvi()]).success).toBe(false);
    expect(animalPapersSchema.safeParse([cvi(), cvi({ id: OTHER })]).success).toBe(true);
  });

  it("gives a health paper thirty days and a test no end", () => {
    expect(defaultExpiry("cvi", at(12, 1))).toEqual(at(12, 31));
    expect(defaultExpiry("tb_test", at(12, 1))).toBeUndefined();
  });
});

describe("whether a paper is good on a day", () => {
  it("is good from the day it was written through the whole of its last day", () => {
    expect(paperCovers(cvi(), new Date(2026, 11, 1, 6))).toBe(true);
    expect(paperCovers(cvi(), new Date(2026, 11, 31, 23, 30))).toBe(true);
  });

  it("is not good before it was written or after it ran out", () => {
    expect(paperCovers(cvi(), at(11, 30))).toBe(false);
    expect(paperCovers(cvi(), new Date(2027, 0, 1, 0, 5))).toBe(false);
  });

  it("is good for good when a test or a permit names no end", () => {
    expect(paperCovers({ kind: "tb_test", issuedOn: at(3, 1) }, at(12, 31))).toBe(true);
    expect(paperEnd({ kind: "permit", issuedOn: at(3, 1) })).toBeUndefined();
  });

  it("gives a health paper saved with no last day its thirty days, never more", () => {
    const blank = { kind: "cvi" as const, issuedOn: at(12, 1) };
    expect(paperEnd(blank)).toEqual(at(12, 31));
    expect(paperCovers(blank, new Date(2026, 11, 31, 23))).toBe(true);
    expect(paperCovers(blank, new Date(2027, 0, 1, 1))).toBe(false);
    expect(paperEnd({ ...blank, expiresOn: at(12, 10) })).toEqual(at(12, 10));
  });
});

describe("the list on the animal", () => {
  it("adds a paper, newest first", () => {
    const older = cvi({ id: OTHER, issuedOn: at(6, 1), expiresOn: at(7, 1) });
    expect(withPaper([older], cvi()).map((paper) => paper.id)).toEqual([ID, OTHER]);
  });

  it("changes the one that is there instead of adding a second", () => {
    const changed = withPaper([cvi()], cvi({ number: "TX-99" }));
    expect(changed).toHaveLength(1);
    expect(changed[0]?.number).toBe("TX-99");
  });

  it("takes one off by its id", () => {
    expect(withoutPaper([cvi(), cvi({ id: OTHER })], ID).map((paper) => paper.id)).toEqual([OTHER]);
    expect(withoutPaper(undefined, ID)).toEqual([]);
  });
});

describe("states", () => {
  it("reads a state from its code or its name", () => {
    expect(stateFrom("TX")).toBe("TX");
    expect(stateFrom(" texas ")).toBe("TX");
    expect(stateFrom("Narnia")).toBeUndefined();
    expect(stateFrom(undefined)).toBeUndefined();
    expect(stateName("OK")).toBe("Oklahoma");
  });

  it("crosses a state line only when both ends are known and differ", () => {
    expect(crossesStateLine("TX", "OK")).toBe(true);
    expect(crossesStateLine("TX", "TX")).toBe(false);
    expect(crossesStateLine(undefined, "OK")).toBe(false);
    expect(crossesStateLine("TX", undefined)).toBe(false);
  });
});

describe("the vet's list", () => {
  it("is the health paper until the farm says otherwise", () => {
    expect(travelPapersOf(undefined)).toEqual(["cvi"]);
    expect(travelPapersOf({})).toEqual(["cvi"]);
  });

  it("is what the farm ticked, in the order the kinds are shown in", () => {
    expect(travelPapersOf({ travelPapers: ["permit", "cvi", "tb_test"] })).toEqual([
      "cvi",
      "tb_test",
      "permit",
    ]);
    expect(travelPapersOf({ travelPapers: [] })).toEqual([]);
  });
});
