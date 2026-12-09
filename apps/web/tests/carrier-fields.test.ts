import { describe, expect, it } from "vitest";

import { carriersToSave } from "../app/_components/carrier-fields.js";

describe("carriersToSave", () => {
  it("keeps only the house-rule defects the person set, and reads a bad value as unknown", () => {
    expect(carriersToSave({ TH: "carrier", DS: "free", PHA: "bogus", XX: "carrier" })).toEqual({
      TH: "carrier",
      DS: "free",
      PHA: "unknown",
    });
  });

  it("writes nothing for a defect that was not touched", () => {
    expect(carriersToSave({})).toEqual({});
  });
});
