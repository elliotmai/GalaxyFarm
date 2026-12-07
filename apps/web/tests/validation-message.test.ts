import { describe, expect, it } from "vitest";

import { humanizeValidationMessage } from "@/lib/validation-message";

describe("humanizeValidationMessage", () => {
  it("says a malformed record id in a sentence, not the schema message", () => {
    expect(humanizeValidationMessage("Not a valid ULID")).toBe(
      "That record is not valid any more. Reload and try again.",
    );
  });

  it("passes messages written for a person through unchanged", () => {
    expect(humanizeValidationMessage("Give the calf a tag")).toBe("Give the calf a tag");
    expect(humanizeValidationMessage("That is not valid")).toBe("That is not valid");
  });
});
