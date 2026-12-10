import { describe, expect, it } from "vitest";

import { customerMatchesSearch } from "../lib/customer-search.js";
import { herdMatchesSearch, herdQueryWords } from "../lib/herd-search.js";
import { matchesEveryWord, normalizeSearchText } from "../lib/search-text.js";

describe("normalizeSearchText", () => {
  it("drops case and accents", () => {
    expect(normalizeSearchText("ANDRÓMEDA")).toBe("andromeda");
  });
});

describe("customer search", () => {
  const pat = {
    name: "Pat ZZ Test",
    phones: ["555-0199"],
    tagTexts: [],
  };

  it("finds 'Last, First' the way QuickBooks files people", () => {
    expect(customerMatchesSearch(pat, "ZZ Test, Pat")).toBe(true);
    expect(customerMatchesSearch(pat, "test pat")).toBe(true);
  });

  it("finds a phone number typed without its punctuation", () => {
    expect(customerMatchesSearch(pat, "5550199")).toBe(true);
    expect(customerMatchesSearch(pat, "555-0199")).toBe(true);
    expect(customerMatchesSearch(pat, "(555) 019")).toBe(true);
  });

  it("still requires every word", () => {
    expect(customerMatchesSearch(pat, "pat zzz")).toBe(false);
    expect(customerMatchesSearch(pat, "5559999")).toBe(false);
  });

  it("matches an empty query", () => {
    expect(customerMatchesSearch(pat, "  ")).toBe(true);
  });
});

describe("matchesEveryWord", () => {
  it("does not read letters as digits", () => {
    expect(matchesEveryWord("abc", [], ["555-0199"])).toBe(false);
  });
});

describe("herd search", () => {
  const animal = {
    name: "Andrómeda",
    tagNumber: "75",
    tagColor: "Green",
    color: "Red Roan",
    breed: "Maine-Anjou",
  };

  it("ignores the word tag", () => {
    expect(herdQueryWords("tag 75")).toBe("75");
    expect(herdMatchesSearch(animal, "tag 75")).toBe(true);
    expect(herdMatchesSearch({ ...animal, tagNumber: "76" }, "tag 75")).toBe(false);
  });

  it("ignores accents", () => {
    expect(herdMatchesSearch(animal, "andromeda")).toBe(true);
    expect(herdMatchesSearch(animal, "ANDRÓMEDA")).toBe(true);
  });

  it("searches color and owner name", () => {
    expect(herdMatchesSearch(animal, "roan")).toBe(true);
    expect(herdMatchesSearch(animal, "waller", "Mike Waller")).toBe(true);
    expect(herdMatchesSearch(animal, "waller")).toBe(false);
  });
});
