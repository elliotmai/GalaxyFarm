import { describe, expect, it } from "vitest";

import { humanizeValidationMessage } from "@/lib/validation-message";

describe("humanizeValidationMessage", () => {
  it("says a malformed record id in a sentence, not the schema message", () => {
    expect(humanizeValidationMessage("Not a valid ULID")).toBe(
      "That record looks damaged. Refresh the page and try again. If it still fails, contact support.",
    );
    expect(humanizeValidationMessage("Invalid uuid")).toBe(
      "That record looks damaged. Refresh the page and try again. If it still fails, contact support.",
    );
  });

  it("passes messages written for a person through unchanged", () => {
    expect(humanizeValidationMessage("Give the calf a tag")).toBe("Give the calf a tag");
    expect(humanizeValidationMessage("That is not valid")).toBe("That is not valid");
    expect(humanizeValidationMessage("Give the day as YYYY-MM-DD.")).toBe(
      "Give the day as YYYY-MM-DD.",
    );
  });

  it("turns a required field into a sentence about filling it in", () => {
    expect(humanizeValidationMessage("Required")).toBe("Fill in this field.");
    expect(humanizeValidationMessage("String must contain at least 1 character(s)")).toBe(
      "Fill in this field.",
    );
  });

  it("states a length limit in characters the user can count", () => {
    expect(humanizeValidationMessage("String must contain at most 80 character(s)")).toBe(
      "Use 80 characters or fewer.",
    );
    expect(humanizeValidationMessage("String must contain at least 3 character(s)")).toBe(
      "Use at least 3 characters.",
    );
  });

  it("states a number limit as the number to enter", () => {
    expect(humanizeValidationMessage("Number must be greater than or equal to 0")).toBe(
      "Enter 0 or more.",
    );
    expect(humanizeValidationMessage("Number must be less than or equal to 100.5")).toBe(
      "Enter 100.5 or less.",
    );
    expect(humanizeValidationMessage("Number must be greater than -3")).toBe(
      "Enter a number above -3.",
    );
    expect(humanizeValidationMessage("Number must be less than 10")).toBe(
      "Enter a number below 10.",
    );
  });

  it("says what kind of value is wanted when the type is wrong", () => {
    expect(humanizeValidationMessage("Expected number, received string")).toBe("Enter a number.");
    expect(humanizeValidationMessage("Expected number, received nan")).toBe("Enter a number.");
    expect(humanizeValidationMessage("Expected integer, received float")).toBe(
      "Enter a whole number.",
    );
    expect(humanizeValidationMessage("Expected boolean, received string")).toBe(
      "That is not valid.",
    );
  });

  it("covers the remaining stock messages", () => {
    expect(humanizeValidationMessage("Invalid date")).toBe("Enter a valid date.");
    expect(humanizeValidationMessage("Invalid email")).toBe(
      "Enter an email address, like name@example.com.",
    );
    expect(humanizeValidationMessage("Invalid enum value. Expected 'a' | 'b', received 'c'")).toBe(
      "Pick one of the options.",
    );
    expect(humanizeValidationMessage("Invalid input")).toBe("That is not valid.");
    expect(humanizeValidationMessage("Array must contain at least 1 element(s)")).toBe(
      "Add at least 1.",
    );
  });
});
