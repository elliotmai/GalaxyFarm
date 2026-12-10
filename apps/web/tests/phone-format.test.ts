import { describe, expect, it } from "vitest";

import { formatPhone, phoneHref } from "@/lib/phone-format";

describe("formatPhone", () => {
  it("reads a US ten-digit number the same however it was typed", () => {
    for (const raw of ["555-010-0100", "(555) 010-0100", "+1 555 010 0100", "1-555-010-0100"]) {
      expect(formatPhone(raw)).toBe("(555) 010-0100");
    }
  });

  it("reads a seven-digit number as three and four", () => {
    expect(formatPhone("555-0100")).toBe("555-0100");
    expect(formatPhone("5550101")).toBe("555-0101");
  });

  it("shows anything else as it was typed", () => {
    expect(formatPhone("  ext 12 ")).toBe("ext 12");
    expect(formatPhone("+44 20 7946 0958")).toBe("+44 20 7946 0958");
  });
});

describe("phoneHref", () => {
  it("carries digits only, for both Call and Text", () => {
    expect(phoneHref("tel", "(555) 010-0100")).toBe("tel:5550100100");
    expect(phoneHref("sms", "555-0100")).toBe("sms:5550100");
  });
});
