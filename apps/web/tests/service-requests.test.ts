import { describe, expect, it } from "vitest";

import {
  GROUP_SERVICES,
  REQUEST_SERVICE_HINTS,
  groupServiceOf,
  requestProblem,
} from "@/lib/service-requests";

describe("requestProblem", () => {
  it("takes a breeding request with the service the customer chose", () => {
    expect(requestProblem({ kind: "breeding", headCount: 3, service: "full" })).toBeUndefined();
    expect(requestProblem({ kind: "breeding", headCount: 3, service: "on_site" })).toBeUndefined();
  });

  it("needs a service on a breeding request", () => {
    expect(requestProblem({ kind: "breeding", headCount: 3 })).toBe(
      "Choose what the farm does for them.",
    );
  });

  it("refuses a breeding service the farm does not offer", () => {
    expect(requestProblem({ kind: "breeding", headCount: 3, service: "spa" as never })).toBe(
      "Choose what the farm does for them.",
    );
  });

  it("takes boarding and other asks with no service", () => {
    expect(requestProblem({ kind: "boarding", headCount: 2 })).toBeUndefined();
    expect(
      requestProblem({ kind: "other", headCount: 1, notes: "Clip two heifers" }),
    ).toBeUndefined();
  });

  it("refuses a service on a boarding or other ask", () => {
    expect(requestProblem({ kind: "boarding", headCount: 2, service: "full" })).toBe(
      "Only breeding asks take a service.",
    );
    expect(requestProblem({ kind: "other", headCount: 1, notes: "Clip", service: "full" })).toBe(
      "Only breeding asks take a service.",
    );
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

describe("groupServiceOf", () => {
  it("reads back only the services the farm offers", () => {
    expect(groupServiceOf("own_cidr")).toBe("own_cidr");
    expect(groupServiceOf("nope")).toBeUndefined();
    expect(groupServiceOf(null)).toBeUndefined();
    expect(groupServiceOf(undefined)).toBeUndefined();
  });

  it("has a hint for every service the form offers", () => {
    for (const value of GROUP_SERVICES) {
      expect(REQUEST_SERVICE_HINTS[value].length).toBeGreaterThan(0);
    }
  });
});
