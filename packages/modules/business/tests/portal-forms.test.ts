import { describe, expect, it } from "vitest";

import {
  BOARDING_AGREEMENT,
  checkSignature,
  cleanSignedName,
  formTemplate,
  signatureFor,
  type SignedForm,
} from "../src/domain/portal-forms";

const ALL = BOARDING_AGREEMENT.statements.map((statement) => statement.key);

describe("boarding agreement template", () => {
  it("is version 1 and built from the owner rules wording", () => {
    expect(BOARDING_AGREEMENT.id).toBe("boarding-agreement");
    expect(BOARDING_AGREEMENT.version).toBe(1);
    expect(BOARDING_AGREEMENT.statements.map((statement) => statement.text)).toEqual([
      "Owner pays feed & supplies",
      "Owner liability for damages",
      "no responsibility assumed",
      "owner handles medical",
    ]);
  });

  it("has unique statement keys", () => {
    expect(new Set(ALL).size).toBe(ALL.length);
  });

  it("resolves by id and rejects unknown ids", () => {
    expect(formTemplate("boarding-agreement")).toBe(BOARDING_AGREEMENT);
    expect(formTemplate("nope")).toBeUndefined();
    expect(formTemplate("")).toBeUndefined();
  });
});

describe("checkSignature", () => {
  it("accepts every statement ticked and a typed name", () => {
    const result = checkSignature("boarding-agreement", {
      acknowledgements: ALL,
      signedName: "Ada Lovelace",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.template.version).toBe(1);
    expect(result.signedName).toBe("Ada Lovelace");
    expect(result.acknowledgements).toEqual(ALL);
  });

  it("requires every statement to be acknowledged", () => {
    for (const missing of ALL) {
      const result = checkSignature("boarding-agreement", {
        acknowledgements: ALL.filter((key) => key !== missing),
        signedName: "Ada Lovelace",
      });
      expect(result.ok).toBe(false);
    }
  });

  it("rejects no ticks at all", () => {
    const result = checkSignature("boarding-agreement", {
      acknowledgements: [],
      signedName: "Ada Lovelace",
    });
    expect(result).toMatchObject({ ok: false });
  });

  it("rejects an acknowledgement that is not a statement on the form", () => {
    const result = checkSignature("boarding-agreement", {
      acknowledgements: [...ALL, "made-up-line"],
      signedName: "Ada Lovelace",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems).toContain("One of the lines is not on this form.");
  });

  it("requires a typed name of at least two non-blank characters", () => {
    for (const signedName of ["", " ", "   ", "A", " A "]) {
      const result = checkSignature("boarding-agreement", { acknowledgements: ALL, signedName });
      expect(result.ok).toBe(false);
    }
    expect(
      checkSignature("boarding-agreement", { acknowledgements: ALL, signedName: "Al" }).ok,
    ).toBe(true);
  });

  it("returns the name trimmed and with single spaces", () => {
    const result = checkSignature("boarding-agreement", {
      acknowledgements: ALL,
      signedName: "  Ada    Lovelace ",
    });
    expect(result).toMatchObject({ ok: true, signedName: "Ada Lovelace" });
  });

  it("returns acknowledgements in template order, whatever order they came in", () => {
    const result = checkSignature("boarding-agreement", {
      acknowledgements: [...ALL].reverse(),
      signedName: "Ada Lovelace",
    });
    expect(result).toMatchObject({ ok: true, acknowledgements: ALL });
  });

  it("rejects an unknown template", () => {
    const result = checkSignature("not-a-form", {
      acknowledgements: ALL,
      signedName: "Ada Lovelace",
    });
    expect(result).toEqual({ ok: false, problems: ["That form does not exist."] });
  });

  it("reports every problem at once", () => {
    const result = checkSignature("boarding-agreement", { acknowledgements: [], signedName: "" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems).toHaveLength(2);
  });
});

describe("cleanSignedName", () => {
  it("trims and collapses inner whitespace", () => {
    expect(cleanSignedName("\t Mary   Ann\n Smith ")).toBe("Mary Ann Smith");
  });
});

describe("signatureFor", () => {
  const signed: SignedForm = {
    formId: "boarding-agreement",
    formVersion: 1,
    signedName: "Ada Lovelace",
    acknowledgements: ALL,
    signedAt: new Date("2026-03-01T12:00:00Z"),
  };

  it("finds the signature for the same template version", () => {
    expect(signatureFor("boarding-agreement", 1, [signed])).toBe(signed);
  });

  it("does not count a signature for an older version", () => {
    expect(signatureFor("boarding-agreement", 2, [signed])).toBeUndefined();
  });

  it("returns nothing when no form is signed", () => {
    expect(signatureFor("boarding-agreement", 1, [])).toBeUndefined();
  });
});
