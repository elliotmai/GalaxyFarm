import { describe, expect, it } from "vitest";

import { formatPhone, phoneDigits, phoneHref } from "@/lib/phone-format";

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

  it("rings the number and leaves the extension to be read", () => {
    // Run together they dial 94055501004, which is somebody else's house.
    expect(phoneHref("tel", "940-555-0100 ext. 4")).toBe("tel:9405550100");
    expect(formatPhone("940-555-0100 ext. 4")).toBe("(940) 555-0100 ext. 4");
    expect(formatPhone("555-0100 x12")).toBe("555-0100 ext. 12");
  });

  it("rings the first number and shows the box as typed when it holds words", () => {
    expect(phoneHref("tel", "940-555-0100 (after 5pm)")).toBe("tel:9405550100");
    expect(formatPhone("940-555-0100 (after 5pm)")).toBe("940-555-0100 (after 5pm)");
    expect(phoneHref("tel", "555-0100 or 555-0199")).toBe("tel:5550100");
    // A plus typed in front of a US number is a slip, and a number abroad
    // reads as it was typed.
    expect(phoneHref("tel", "+(940) 555-0100")).toBe("tel:9405550100");
    expect(phoneHref("tel", "+940-555-0100")).toBe("tel:+9405550100");
    expect(formatPhone("+940-555-0100")).toBe("+940-555-0100");
    expect(phoneHref("tel", "5550100 ext. 4 after 5pm")).toBe("tel:5550100");
    expect(formatPhone("5550100 ext. 4 after 5pm")).toBe("5550100 ext. 4 after 5pm");
  });

  it("keeps the plus on a number abroad, and makes no link of a box with no number", () => {
    expect(phoneHref("tel", "+44 20 7946 0958")).toBe("tel:+442079460958");
    expect(phoneHref("tel", "PO Box 4501")).toBe("tel:");
    expect(phoneDigits("PO Box 4501")).toBe("");
    expect(phoneDigits("+44 20 7946 0958")).toBe("442079460958");
  });
});
