import { describe, expect, it } from "vitest";

import { lotRegistration, numberForms } from "../lib/sale-registrations";

describe("whose number is this", () => {
  it("reads the association in front", () => {
    expect(lotRegistration("AAA 19770249", undefined)).toMatchObject({
      code: "ANGUS",
      association: "Angus",
      regNumber: "19770249",
    });
    expect(lotRegistration("AHA P44817063", "Polled Hereford")).toMatchObject({ code: "HERF" });
    expect(lotRegistration("AMAA 573350", "MaineAngus")).toMatchObject({ code: "MAINE" });
  });
  it("falls back to the breed when the number is bare", () => {
    expect(lotRegistration("4773122", "3/4 SM 1/4 AN")).toMatchObject({
      code: "SIMM",
      association: "Simmental",
    });
    expect(lotRegistration("3713345", "1/2 SM 1/2 AN")?.code).toBe("SIMM");
  });
  it("gives up rather than guess", () => {
    expect(lotRegistration("4773122", undefined)).toBeUndefined();
    expect(lotRegistration("pending", "Angus")).toBeUndefined();
    expect(lotRegistration(undefined, "Angus")).toBeUndefined();
  });
  it("tries a number with and without its letter", () => {
    expect(numberForms("P44817063")).toEqual(["P44817063", "44817063"]);
    expect(numberForms("4773122")).toEqual(["4773122"]);
  });
});
