import { describe, expect, it } from "vitest";

import { requestProblem } from "@/lib/service-requests";

describe("requestProblem", () => {
  it("takes a plain breeding request", () => {
    expect(requestProblem({ kind: "breeding", headCount: 3 })).toBeUndefined();
  });

  it("refuses a kind it does not offer", () => {
    expect(requestProblem({ kind: "spa" as never, headCount: 1 })).toBe("Choose a service.");
  });

  it("refuses a head count outside 1 to 200, or a fraction", () => {
    expect(requestProblem({ kind: "boarding", headCount: 0 })).toMatch(/how many head/);
    expect(requestProblem({ kind: "boarding", headCount: 201 })).toMatch(/how many head/);
    expect(requestProblem({ kind: "boarding", headCount: 1.5 })).toMatch(/how many head/);
  });

  it("needs a note when the request is for something else", () => {
    expect(requestProblem({ kind: "other", headCount: 1 })).toBe("Say what you need in the note.");
    expect(
      requestProblem({ kind: "other", headCount: 1, notes: "Clip two heifers" }),
    ).toBeUndefined();
  });

  it("refuses a date that is not a date", () => {
    expect(requestProblem({ kind: "breeding", headCount: 1, preferredOn: new Date("nope") })).toBe(
      "That date did not read as a date.",
    );
  });
});
