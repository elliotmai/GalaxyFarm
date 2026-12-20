import { describe, expect, it } from "vitest";

import {
  provenLine,
  sharedCautions,
} from "../app/(admin)/admin/breeding/_components/sire-pane.js";

/**
 * "Not proven" is said once above the sire list (audit B22). Nineteen rows each
 * carrying the same pill and the same caution said one thing nineteen times.
 */

type Sires = Parameters<typeof provenLine>[0];

const sire = (standing: "pick" | "unproven", cautions: readonly string[] = []) =>
  ({ standing, cautions, problems: [] }) as unknown as Sires[number];

const UNTESTED = "Not tested free of TH, PHA, DS";

describe("the line above the sire list", () => {
  it("says it once when no bull is proven, with what they all share", () => {
    const sires = [
      sire("unproven", [UNTESTED]),
      sire("unproven", [UNTESTED, "His pedigree is too thin to check kinship"]),
    ];
    expect(sharedCautions(sires)).toEqual([UNTESTED]);
    expect(provenLine(sires)).toBe(
      "None of these bulls is proven. Every one: Not tested free of TH, PHA, DS.",
    );
  });

  it("counts the unproven ones when some bulls are tested clean", () => {
    const sires = [sire("pick"), sire("unproven", [UNTESTED]), sire("unproven", [UNTESTED])];
    expect(provenLine(sires)).toBe(
      "2 of 3 are not proven; the tested ones are marked. Every unproven one: Not tested free of TH, PHA, DS.",
    );
  });

  it("keeps one bull's caution on his own row, and says nothing when all are clean", () => {
    expect(sharedCautions([sire("unproven", [UNTESTED])])).toEqual([]);
    expect(provenLine([sire("unproven", [UNTESTED])])).toBe("This bull is not proven.");
    expect(provenLine([sire("pick"), sire("pick")])).toBeUndefined();
    expect(provenLine([])).toBeUndefined();
  });
});
