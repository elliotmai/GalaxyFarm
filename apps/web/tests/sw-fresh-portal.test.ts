import { describe, expect, it } from "vitest";

import { drawsFresh, opensFromDevice } from "../lib/sw-contract";

/**
 * A signed form and a sent request are asked of the server first. The rest of
 * the signed-in app keeps opening from the device copy.
 */
describe("drawsFresh", () => {
  it("asks the server first for the forms and requests a customer has just changed", () => {
    expect(drawsFresh("/account/forms")).toBe(true);
    expect(drawsFresh("/account/forms/boarding-agreement")).toBe(true);
    expect(drawsFresh("/account/requests")).toBe(true);
    expect(drawsFresh("/account/requests/new")).toBe(true);
  });

  it("leaves the rest of the portal and the admin on the device copy", () => {
    expect(drawsFresh("/account")).toBe(false);
    expect(drawsFresh("/admin/cattle")).toBe(false);
    expect(drawsFresh("/account/formsish")).toBe(false);
  });

  it("is checked before the device-first rule, so those pages are still device-first otherwise", () => {
    expect(opensFromDevice("/account/forms/boarding-agreement")).toBe(true);
    expect(opensFromDevice("/account")).toBe(true);
  });
});
