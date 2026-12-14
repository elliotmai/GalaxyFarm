import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Simple or Full on the person's row (design requirements 2026-12-10,
 * section 1: "each person has a saved Simple or Full setting"), so it follows
 * them to a second device, with this device's old cookie as the fallback.
 */

const rows: { view: string | null }[] = [];
let fails = false;
const written: unknown[] = [];

vi.mock("@/lib/credential-store", () => ({
  database: () => ({
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => {
            if (fails) throw new Error("database away");
            return rows;
          },
        }),
      }),
    }),
    update: () => ({
      set: (values: unknown) => ({
        where: async () => {
          written.push(values);
        },
      }),
    }),
  }),
}));

const { readSavedView, writeSavedView } = await import("../lib/view-store");
const { viewCookieValue } = await import("../lib/view-setting");

const ME = "01JDZ0000000000000000000ME";

describe("the saved view", () => {
  beforeEach(() => {
    rows.length = 0;
    written.length = 0;
    fails = false;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("reads the person's row, whatever this device's cookie says", () => {
    rows.push({ view: "simple" });
    return expect(readSavedView(ME, viewCookieValue("full", ME))).resolves.toBe("simple");
  });

  it("falls back to this device's cookie when the row has nothing saved", async () => {
    rows.push({ view: null });
    await expect(readSavedView(ME, viewCookieValue("simple", ME))).resolves.toBe("simple");
    await expect(readSavedView(ME, undefined)).resolves.toBe("full");
  });

  it("opens Full when the row cannot be read and the device has no choice", async () => {
    fails = true;
    await expect(readSavedView(ME, undefined)).resolves.toBe("full");
  });

  it("ignores a value nobody wrote", async () => {
    rows.push({ view: "tiny" });
    await expect(readSavedView(ME, undefined)).resolves.toBe("full");
  });

  it("saves the choice on the row", async () => {
    await writeSavedView(ME, "simple");
    expect(written).toEqual([{ view: "simple" }]);
  });
});
