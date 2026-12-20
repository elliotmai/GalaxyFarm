import { describe, expect, it } from "vitest";

import { checkEggOrder, eggCountLabel } from "@/lib/egg-orders";

describe("egg orders", () => {
  it("counts by the half dozen and says it in eggs", () => {
    expect(eggCountLabel(1)).toBe("1 half dozen (6 eggs)");
    expect(eggCountLabel(2)).toBe("2 half dozen (a dozen)");
    expect(eggCountLabel(3)).toBe("3 half dozen (18 eggs)");
    expect(eggCountLabel(4)).toBe("4 half dozen (2 dozen)");
  });

  it("accepts a name, city and count, and trims them", () => {
    expect(checkEggOrder({ name: " Sam Lee ", city: " Decatur ", halfDozens: 2 })).toEqual({
      ok: true,
      value: { name: "Sam Lee", city: "Decatur", halfDozens: 2, comments: "" },
    });
  });

  it("refuses a missing name or city, a bad count and long comments", () => {
    expect(checkEggOrder({ name: "", city: "Decatur", halfDozens: 1 }).ok).toBe(false);
    expect(checkEggOrder({ name: "Sam", city: "", halfDozens: 1 }).ok).toBe(false);
    expect(checkEggOrder({ name: "Sam", city: "Decatur", halfDozens: 0 }).ok).toBe(false);
    expect(checkEggOrder({ name: "Sam", city: "Decatur", halfDozens: 1.5 }).ok).toBe(false);
    expect(checkEggOrder({ name: "Sam", city: "Decatur", halfDozens: 99 }).ok).toBe(false);
    expect(
      checkEggOrder({ name: "Sam", city: "Decatur", halfDozens: 1, comments: "x".repeat(501) }).ok,
    ).toBe(false);
  });
});
