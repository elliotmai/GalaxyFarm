import { describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import type { ParentRef } from "../src/domain/cattle-profile.js";
import type { GeneticTest } from "../src/domain/genetics.js";
import type { PedigreeSource } from "../src/domain/pedigree.js";
import {
  breedChoices,
  breedsFromNote,
  gatherTank,
  matchesBreed,
  normalizeBreed,
  pedigreeGaps,
  rankSires,
  sireBreedsOf,
  UNKNOWN_BREED,
  withoutTankBulls,
  type PlannerCow,
  type SireCandidate,
} from "../src/domain/sire-ranking.js";

const id = (value: string) => value as Ulid;
const ext = (value: string): ParentRef => ({ kind: "external", id: id(value) });

function sourceOf(tree: Record<string, { sire?: string; dam?: string }>): PedigreeSource {
  return {
    parentsOf(parent) {
      const entry = tree[parent.id];
      if (entry === undefined) return undefined;
      return {
        ...(entry.sire === undefined ? {} : { sire: ext(entry.sire) }),
        ...(entry.dam === undefined ? {} : { dam: ext(entry.dam) }),
      };
    },
    describe(parent) {
      return tree[parent.id] === undefined ? undefined : { name: parent.id };
    },
  };
}

const clean: GeneticTest[] = [
  { defect: "TH", status: "free" },
  { defect: "PHA", status: "free" },
  { defect: "DS", status: "free" },
];

/*
 * Cow C: sire S1, dam D1. S1's sire is G.
 * Bull Half: sire G too, so he is C's half-uncle (her sire's half-brother).
 * Bull Brother: sire S1, so he is her paternal half-brother (12.5%).
 * Bull Stranger: unrelated, with his own parents on file.
 */
const tree = sourceOf({
  C: { sire: "S1", dam: "D1" },
  S1: { sire: "G", dam: "GD" },
  D1: { sire: "X", dam: "Y" },
  Brother: { sire: "S1", dam: "Other" },
  Stranger: { sire: "P", dam: "Q" },
  Half: { sire: "G", dam: "Z" },
  G: {},
  GD: {},
  X: {},
  Y: {},
  Other: {},
  P: {},
  Q: {},
  Z: {},
});

const cow: PlannerCow = { ref: ext("C"), name: "Cassiopeia", tests: clean };

function candidate(over: Partial<SireCandidate> & { key: string }): SireCandidate {
  return {
    name: over.key,
    breeds: [],
    straws: [],
    origin: "papers",
    ...over,
  };
}

describe("breeds as written on a tank sheet", () => {
  it("reads the sheet's spellings into one breed", () => {
    expect(normalizeBreed("Maine")).toBe("Maine-Anjou");
    expect(normalizeBreed("Waygu")).toBe("Wagyu");
    expect(normalizeBreed("Wuygu")).toBe("Wagyu");
    expect(normalizeBreed("MA")).toBe("Maine-Anjou");
    expect(normalizeBreed("Bucking")).toBeUndefined();
  });

  it("splits a cross and refuses a note that is not all breeds", () => {
    expect(breedsFromNote("Chi / Maine")).toEqual(["Chianina", "Maine-Anjou"]);
    expect(breedsFromNote("Red Angus")).toEqual(["Red Angus"]);
    expect(breedsFromNote("Maine, from the Willis sale")).toEqual([]);
    expect(breedsFromNote(undefined)).toEqual([]);
  });

  it("prefers the papers over the note", () => {
    expect(
      sireBreedsOf({ breedComposition: [{ breed: "MA", percent: 100 }], note: "Angus" }),
    ).toEqual(["Maine-Anjou"]);
    expect(sireBreedsOf({ note: "Angus" })).toEqual(["Angus"]);
  });
});

describe("ranking bulls for a cow", () => {
  it("blocks any known carrier, whatever the code", () => {
    const [ranked] = rankSires(
      [
        candidate({
          key: "a",
          ref: ext("Stranger"),
          tests: [...clean, { defect: "NH", status: "carrier" }],
        }),
      ],
      cow,
      tree,
    );
    expect(ranked?.standing).toBe("blocked");
    expect(ranked?.problems[0]).toContain("NH");
  });

  it("blocks a half-sibling and names why", () => {
    const [ranked] = rankSires(
      [candidate({ key: "b", ref: ext("Brother"), tests: clean })],
      cow,
      tree,
    );
    expect(ranked?.standing).toBe("blocked");
    expect(ranked?.problems[0]).toMatch(/Too close: 12\.5%/);
  });

  it("allows a distant relative with a caution", () => {
    const [ranked] = rankSires(
      [candidate({ key: "h", ref: ext("Half"), tests: clean })],
      cow,
      tree,
    );
    // Half-uncle through one grandsire: (1/2)^(1+2+1) = 6.25%.
    expect(ranked?.standing).toBe("pick");
    expect(ranked?.coefficient).toBeCloseTo(0.0625);
    expect(ranked?.cautions.join(" ")).toContain("first cousins");
  });

  it("flags an untested or unlinked bull without blocking him", () => {
    const ranked = rankSires(
      [
        candidate({ key: "u", ref: ext("Stranger"), tests: [] }),
        candidate({ key: "n", name: "Moves Like Jagger", origin: "tank" }),
      ],
      cow,
      tree,
    );
    expect(ranked.map((sire) => sire.standing)).toEqual(["unproven", "unproven"]);
    // The straw is unproven for having no tests; the missing link is a caution.
    const unlinked = ranked.find((sire) => sire.candidate.key === "n");
    expect(unlinked?.cautions.join(" ")).toContain("kinship can't be checked");
  });

  it("blocks unproven bulls when asked to", () => {
    const [ranked] = rankSires(
      [candidate({ key: "u", ref: ext("Stranger"), tests: [] })],
      cow,
      tree,
      {
        blockUnproven: true,
      },
    );
    expect(ranked?.standing).toBe("blocked");
  });

  it("only offers a carrier cow bulls tested free of what she carries", () => {
    const carrier: PlannerCow = { ...cow, tests: [{ defect: "PHA", status: "carrier" }] };
    const ranked = rankSires(
      [
        candidate({ key: "free", ref: ext("Stranger"), tests: clean }),
        candidate({ key: "untested", ref: ext("Stranger"), tests: [] }),
      ],
      carrier,
      tree,
    );
    expect(ranked.find((s) => s.candidate.key === "free")?.standing).toBe("pick");
    expect(ranked.find((s) => s.candidate.key === "untested")?.standing).toBe("blocked");
  });

  it("puts the tank first, then clean before unproven, and blocked last", () => {
    const ranked = rankSires(
      [
        candidate({ key: "papers-clean", ref: ext("Stranger"), tests: clean }),
        candidate({
          key: "tank-unproven",
          origin: "tank",
          straws: [{ id: id("s1"), strawsOnHand: 4 }],
        }),
        candidate({
          key: "tank-clean",
          ref: ext("Stranger"),
          tests: clean,
          origin: "tank",
          straws: [{ id: id("s2"), strawsOnHand: 2 }],
        }),
        candidate({
          key: "tank-blocked",
          ref: ext("Brother"),
          tests: clean,
          origin: "tank",
          straws: [{ id: id("s3"), strawsOnHand: 40 }],
        }),
      ],
      cow,
      tree,
    );
    expect(ranked.map((sire) => sire.candidate.key)).toEqual([
      "tank-clean",
      "tank-unproven",
      "papers-clean",
      "tank-blocked",
    ]);
  });

  it("offers a customer's straws only for that customer's cows, and first", () => {
    const theirs = candidate({
      key: "theirs",
      origin: "tank",
      ownerContactId: id("owner"),
      straws: [{ id: id("s9"), strawsOnHand: 1 }],
    });
    const ours = candidate({
      key: "ours",
      origin: "tank",
      straws: [{ id: id("s8"), strawsOnHand: 30 }],
    });

    expect(rankSires([theirs, ours], cow, tree).map((s) => s.candidate.key)).toEqual(["ours"]);
    const customerCow: PlannerCow = {
      ref: ext("C"),
      name: "Waller 52",
      ownerContactId: id("owner"),
    };
    expect(rankSires([ours, theirs], customerCow, tree).map((s) => s.candidate.key)).toEqual([
      "theirs",
      "ours",
    ]);
  });
});

describe("kinship through a sire with his own pedigree", () => {
  it("reads a bull bred to his daughter as 25%, not more", () => {
    // S1 has his parents on file; they must not count again through him.
    const [ranked] = rankSires(
      [candidate({ key: "dad", ref: ext("S1"), tests: clean })],
      cow,
      tree,
    );
    expect(ranked?.coefficient).toBeCloseTo(0.25);
    expect(ranked?.standing).toBe("blocked");
  });
});

describe("the breed filter", () => {
  it("lists breeds by how many bulls carry them and matches unknowns", () => {
    const ranked = rankSires(
      [
        candidate({ key: "a", breeds: ["Angus"] }),
        candidate({ key: "b", breeds: ["Maine-Anjou"] }),
        candidate({ key: "c", breeds: ["Maine-Anjou", "Chianina"] }),
        candidate({ key: "d" }),
      ],
      cow,
      tree,
    );
    expect(breedChoices(ranked)).toEqual(["Maine-Anjou", "Angus", "Chianina"]);
    expect(ranked.filter((s) => matchesBreed(s, "Maine-Anjou")).length).toBe(2);
    expect(
      ranked.filter((s) => matchesBreed(s, UNKNOWN_BREED)).map((s) => s.candidate.key),
    ).toEqual(["d"]);
  });
});

describe("gathering the tank", () => {
  it("makes one bull of the same name in three canisters, keyed by the fullest line", () => {
    const gathered = gatherTank(
      [
        { id: id("l1"), sireName: "Moves Like Jagger", strawsOnHand: 20, notes: "Maine" },
        { id: id("l2"), sireName: "moves  like jagger", strawsOnHand: 29, notes: "Maine" },
        { id: id("l3"), sireName: "Moves Like Jagger", strawsOnHand: 9, ownerContactId: id("o") },
      ],
      () => undefined,
    );
    expect(gathered).toHaveLength(2);
    const ours = gathered.find((c) => c.ownerContactId === undefined);
    expect(ours?.key).toBe("straw:l2");
    expect(ours?.straws.map((s) => s.strawsOnHand)).toEqual([29, 20]);
    expect(ours?.breeds).toEqual(["Maine-Anjou"]);
  });

  it("uses the linked record's breeds and tests, and drops him from the papers list", () => {
    const gathered = gatherTank(
      [{ id: id("l1"), sireName: "Montego Bay", strawsOnHand: 22, sireExternalId: id("mb") }],
      () => ({ name: "ZNT Montego Bay", breeds: ["Maine-Anjou"], tests: clean }),
    );
    expect(gathered[0]?.tests).toEqual(clean);
    const papers = withoutTankBulls(
      [candidate({ key: "external:mb", ref: ext("mb") }), candidate({ key: "x", ref: ext("x") })],
      gathered,
    );
    expect(papers.map((c) => c.key)).toEqual(["x"]);
  });
});

describe("what the cow's pedigree lacks", () => {
  it("keeps a tested-clean bull a pick for a cow with no pedigree, without repeating the gap", () => {
    const bare: PlannerCow = { ref: ext("Nobody"), name: "Waller 52" };
    const [ranked] = rankSires(
      [candidate({ key: "s", ref: ext("Stranger"), tests: clean })],
      bare,
      tree,
    );
    expect(ranked?.standing).toBe("pick");
    expect(ranked?.cautions).toEqual([]);
  });

  it("says when there is nothing to check", () => {
    const bare: PlannerCow = { ref: ext("Nobody"), name: "Waller 52" };
    expect(pedigreeGaps(bare, tree)[0]).toContain("No sire or dam on file for Waller 52");
    expect(pedigreeGaps(cow, tree)).toEqual([]);
  });
});
