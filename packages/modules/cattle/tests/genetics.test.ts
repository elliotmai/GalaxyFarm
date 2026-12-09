import { describe, expect, it } from "vitest";

import {
  carrierBlocksPairing,
  carrierCondition,
  carrierSummary,
  carriedDefects,
  herdRuleVerdict,
  matingAllowed,
  matingDefectRisk,
  statusOf,
  untestedDefects,
  withCarriers,
  type GeneticTest,
} from "../src/domain/genetics.js";

/**
 * The defect rules (§5.2).
 *
 * The thing worth testing here is not the arithmetic — it is the two places
 * where a plausible simplification would let a defect into the herd: treating
 * untested as free, and waiting for both sides to carry before saying
 * anything.
 */

const test = (defect: GeneticTest["defect"], status: GeneticTest["status"]): GeneticTest => ({
  defect,
  status,
});

const FREE_OF_ALL: GeneticTest[] = [test("TH", "free"), test("PHA", "free"), test("DS", "free")];

describe("defect status", () => {
  it("reads nothing recorded as untested rather than as free", () => {
    // The whole risk on this place is an untested animal out of a carrier
    // line. Defaulting to free is how one gets bought.
    expect(statusOf([], "TH")).toBe("untested");
  });

  it("counts an affected animal as carrying it, because it does", () => {
    expect(carriedDefects([test("PHA", "affected")])).toEqual(["PHA"]);
  });

  it("does not count free-by-parentage as carrying", () => {
    expect(carriedDefects([test("TH", "free_by_parentage")])).toEqual([]);
  });
});

describe("the house rule", () => {
  it("passes an animal free of all three", () => {
    expect(herdRuleVerdict(FREE_OF_ALL)).toEqual({ clean: true, carried: [], untested: [] });
  });

  it("fails a carrier, not only an affected animal", () => {
    // Carrier × free produces no affected calves, so the genetics alone would
    // permit this animal. The owner's rule is stricter on purpose.
    const verdict = herdRuleVerdict([
      test("TH", "carrier"),
      test("PHA", "free"),
      test("DS", "free"),
    ]);

    expect(verdict.clean).toBe(false);
    expect(verdict.carried).toEqual(["TH"]);
  });

  it("fails an untested animal without calling it a carrier", () => {
    const verdict = herdRuleVerdict([test("TH", "free")]);

    expect(verdict.clean).toBe(false);
    expect(verdict.carried).toEqual([]);
    expect(verdict.untested).toEqual(["PHA", "DS"]);
  });

  it("ignores defects outside the rule when saying what is untested", () => {
    // A bull free of TH, PHA and DS and untested for osteopetrosis meets the
    // rule as written. Reporting him as untested would bar an animal that
    // passes.
    expect(untestedDefects(FREE_OF_ALL)).toEqual([]);
  });
});

describe("what a pairing risks", () => {
  it("puts carrier by carrier at a quarter affected and a half carrier", () => {
    const [risk] = matingDefectRisk([test("TH", "carrier")], [test("TH", "carrier")], ["TH"]);

    expect(risk?.affectedChance).toBeCloseTo(0.25);
    expect(risk?.carrierChance).toBeCloseTo(0.75);
  });

  it("puts carrier by free at nothing affected and half carriers", () => {
    const [risk] = matingDefectRisk([test("PHA", "carrier")], [test("PHA", "free")], ["PHA"]);

    expect(risk?.affectedChance).toBe(0);
    expect(risk?.carrierChance).toBeCloseTo(0.5);
  });

  it("has an affected animal passing it every time", () => {
    const [risk] = matingDefectRisk([test("DS", "affected")], [test("DS", "carrier")], ["DS"]);

    expect(risk?.affectedChance).toBeCloseTo(0.5);
    expect(risk?.carrierChance).toBe(1);
  });

  it("says nothing at all about two free animals", () => {
    expect(matingDefectRisk(FREE_OF_ALL, FREE_OF_ALL, ["TH", "PHA", "DS"])).toEqual([]);
  });

  it("reports an untested side as uncertain rather than as safe", () => {
    const [risk] = matingDefectRisk([test("TH", "free")], [], ["TH"]);

    expect(risk?.uncertain).toBe(true);
    expect(risk?.affectedChance).toBe(0);
  });
});

describe("whether the pairing is allowed", () => {
  it("allows two clean animals", () => {
    expect(matingAllowed(FREE_OF_ALL, FREE_OF_ALL).allowed).toBe(true);
  });

  it("refuses on one carrier, without waiting for the second", () => {
    const verdict = matingAllowed([test("TH", "carrier")], FREE_OF_ALL);

    expect(verdict.allowed).toBe(false);
    expect(verdict.carried).toEqual(["TH"]);
  });

  it("flags an untested side without refusing it", () => {
    // The fix here is a hair card, not a different bull, and refusing outright
    // would stop work over paperwork.
    const verdict = matingAllowed(FREE_OF_ALL, [test("TH", "free")]);

    expect(verdict.allowed).toBe(true);
    expect(verdict.untested).toEqual(["PHA", "DS"]);
  });
});

describe("carrier condition (TH, PHA, DS)", () => {
  const tests: GeneticTest[] = [
    { defect: "TH", status: "free" },
    { defect: "PHA", status: "carrier" },
    { defect: "DS", status: "suspect" },
  ];

  it("reads free, carrier and unknown from the existing statuses", () => {
    expect(carrierCondition(tests, "TH")).toBe("free");
    expect(carrierCondition(tests, "PHA")).toBe("carrier");
    expect(carrierCondition(tests, "DS")).toBe("unknown");
    expect(carrierSummary(tests).map((row) => row.condition)).toEqual([
      "free",
      "carrier",
      "unknown",
    ]);
  });

  it("treats affected as carrier and free by parentage as free", () => {
    expect(carrierCondition([{ defect: "TH", status: "affected" }], "TH")).toBe("carrier");
    expect(carrierCondition([{ defect: "TH", status: "free_by_parentage" }], "TH")).toBe("free");
  });

  it("blocks any carrier on our side of the place", () => {
    const ours = { sireCustomer: false, damCustomer: false };
    expect(carrierBlocksPairing(tests, [], ours)).toEqual({
      blocking: true,
      carried: ["PHA"],
    });
    // A carrier of ours bred to a customer's free bull is still ours to refuse.
    expect(
      carrierBlocksPairing([], tests, { sireCustomer: true, damCustomer: false }).blocking,
    ).toBe(true);
  });

  it("is information only when both sides are customers' cattle", () => {
    const result = carrierBlocksPairing(tests, [], { sireCustomer: true, damCustomer: true });
    expect(result.blocking).toBe(false);
    expect(result.carried).toEqual(["PHA"]);
  });

  it("does not block a clean pairing", () => {
    expect(
      carrierBlocksPairing([{ defect: "TH", status: "free" }], [], {
        sireCustomer: false,
        damCustomer: false,
      }).blocking,
    ).toBe(false);
  });
});

describe("withCarriers", () => {
  it("writes free and carrier, and takes unknown back to untested", () => {
    const before: GeneticTest[] = [
      { defect: "TH", status: "carrier" },
      { defect: "M1", status: "carrier" },
    ];
    const after = withCarriers(before, { TH: "unknown", PHA: "free", DS: "carrier" });
    expect(statusOf(after, "TH")).toBe("untested");
    expect(statusOf(after, "PHA")).toBe("free");
    expect(statusOf(after, "DS")).toBe("carrier");
    // A defect that was not in the form is left alone.
    expect(statusOf(after, "M1")).toBe("carrier");
  });
});
