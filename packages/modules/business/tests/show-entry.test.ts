import { describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import {
  packedCount,
  placingWords,
  SHOW_BOX_START,
  showEntrySchema,
} from "../src/domain/entities.js";

/** Show entries typed in by hand (SHOW-R1, R10, R11): the result words and the box. */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const AT = new Date("2026-08-11T12:00:00Z");
const entry = {
  id: id(1),
  propertyId: id(0),
  createdAt: AT,
  updatedAt: AT,
  enrollmentId: id(2),
  showName: "County Fair",
  showDate: new Date("2027-07-20"),
  requestUsToShow: false,
};

describe("placingWords", () => {
  it("says nothing until she has a placing or a premium", () => {
    expect(placingWords({ entrants: 11 })).toBeUndefined();
  });

  it("gives a premium on its own", () => {
    expect(placingWords({ premium: { cents: 2500 } })).toBe("$25.00 premium");
  });

  it("gives the place, the class size and the premium", () => {
    expect(placingWords({ placing: 3, entrants: 11, premium: { cents: 2500 } })).toBe(
      "3rd of 11 · $25.00 premium",
    );
  });

  it("uses the right ending, 11th to 13th included", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 112].map((n) => placingWords({ placing: n }))).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "11th",
      "12th",
      "13th",
      "21st",
      "22nd",
      "112th",
    ]);
  });

  it("leaves out a zero premium", () => {
    expect(placingWords({ placing: 1, premium: { cents: 0 } })).toBe("1st");
  });
});

describe("the show box", () => {
  it("counts what is packed", () => {
    expect(
      packedCount({
        packing: [
          { item: "Show halter", packed: true },
          { item: "Hay", packed: false },
        ],
      }),
    ).toEqual({ packed: 1, of: 2 });
  });

  it("counts an entry with no box as empty", () => {
    expect(packedCount({})).toEqual({ packed: 0, of: 0 });
  });

  it("starts from a list with no repeats", () => {
    expect(new Set(SHOW_BOX_START).size).toBe(SHOW_BOX_START.length);
  });
});

describe("showEntrySchema", () => {
  it("takes a full entry", () => {
    const parsed = showEntrySchema.safeParse({
      ...entry,
      showClass: "Heifer calf, class 4",
      entriesCloseOn: new Date("2027-06-30"),
      entryFee: { cents: 3500 },
      enteredBy: "owner",
      placing: 2,
      entrants: 9,
      premium: { cents: 1500 },
      judgeRemarks: "Good depth of rib.",
      packing: [{ item: "Hay", packed: true }],
    });
    expect(parsed.success).toBe(true);
  });

  it("refuses a placing below the size of her class", () => {
    const parsed = showEntrySchema.safeParse({ ...entry, placing: 12, entrants: 11 });
    expect(parsed.success).toBe(false);
  });

  it("refuses a placing of zero", () => {
    expect(showEntrySchema.safeParse({ ...entry, placing: 0 }).success).toBe(false);
  });
});
