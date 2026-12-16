import { describe, expect, it } from "vitest";

import { cleanInk, INK_MAX_STROKES } from "@/lib/office-ink";

describe("cleanInk", () => {
  const stroke = {
    c: "#1b1b1b",
    w: 3,
    p: [
      [0.1234567, 0.5],
      [0.2, 0.6],
    ],
  };

  it("keeps a good drawing, rounding points", () => {
    expect(cleanInk([stroke])).toEqual([
      {
        c: "#1b1b1b",
        w: 3,
        p: [
          [0.123, 0.5],
          [0.2, 0.6],
        ],
      },
    ]);
    expect(cleanInk([])).toEqual([]);
  });

  it("refuses anything this board could not have drawn", () => {
    expect(cleanInk("nope")).toBeUndefined();
    expect(cleanInk([{ ...stroke, c: "red" }])).toBeUndefined();
    expect(cleanInk([{ ...stroke, w: 99 }])).toBeUndefined();
    expect(cleanInk([{ ...stroke, p: [[2, 0.5]] }])).toBeUndefined();
    expect(cleanInk([{ ...stroke, p: [] }])).toBeUndefined();
    expect(cleanInk(Array.from({ length: INK_MAX_STROKES + 1 }, () => stroke))).toBeUndefined();
  });
});
