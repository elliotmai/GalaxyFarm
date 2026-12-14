import { describe, expect, it } from "vitest";

import { fromDollars } from "../src/value-objects/money.js";

describe("fromDollars on typed text", () => {
  it("reads a dollar sign, commas and spaces as a person types them", () => {
    expect(fromDollars("$1,200.50").cents).toBe(120050);
    expect(fromDollars(" 25 ").cents).toBe(2500);
    expect(fromDollars(3.1).cents).toBe(310);
  });

  it("says what is wrong with text that is not an amount", () => {
    expect(() => fromDollars("twelve")).toThrow("Enter the amount as a number");
    expect(() => fromDollars("")).not.toThrow();
  });
});
