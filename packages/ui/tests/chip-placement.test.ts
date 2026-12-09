import { describe, expect, it } from "vitest";

import {
  CANVAS_CONTROL_GAP,
  CANVAS_CONTROL_PITCH,
  CANVAS_CONTROL_SIZE,
  CHIP_HEIGHT,
  CHIP_HIT_AREA,
  CHIP_ROW_PITCH,
  CHIP_WIDTH,
  chipPlacement,
} from "../src/spatial-editor/chip-button.js";

/**
 * Chips in a shape (a pen, a bed) are laid out in a block below its label.
 *
 * Each chip's touch target is 44px tall and centred on it (`before:h-11`). Rows
 * closer than that put one row's target over the next row's chips, so the row
 * pitch is held to the hit area. Columns are held to the chip width for the
 * same reason. Garden beds use this layout too, so the single-chip position is
 * pinned as well.
 */

const ANCHOR = { x: 300, y: 200 };

describe("chip layout", () => {
  it("keeps rows at least a 44px touch target apart", () => {
    expect(CHIP_HIT_AREA).toBe(44);
    expect(CHIP_ROW_PITCH).toBeGreaterThanOrEqual(CHIP_HIT_AREA);
    expect(CHIP_ROW_PITCH).toBeGreaterThanOrEqual(CHIP_HEIGHT);
  });

  it("puts consecutive rows a full hit area apart, for a pen of nine", () => {
    const points = Array.from({ length: 9 }, (_, index) =>
      chipPlacement(ANCHOR, index, 9),
    );
    // Three columns, three rows: index 0, 3 and 6 share a column.
    const column = [points[0]!, points[3]!, points[6]!];
    for (let row = 1; row < column.length; row += 1) {
      const gap = column[row]!.y - column[row - 1]!.y;
      expect(gap).toBeGreaterThanOrEqual(CHIP_HIT_AREA);
    }
  });

  it("keeps neighbouring chips in a row a chip-width apart, so their targets do not meet", () => {
    const points = Array.from({ length: 9 }, (_, index) =>
      chipPlacement(ANCHOR, index, 9),
    );
    const firstRow = points.slice(0, 3);
    for (let column = 1; column < firstRow.length; column += 1) {
      const gap = firstRow[column]!.x - firstRow[column - 1]!.x;
      expect(gap).toBeGreaterThanOrEqual(CHIP_WIDTH);
    }
    // Same row, same y.
    expect(new Set(firstRow.map((point) => point.y)).size).toBe(1);
  });

  it("no two chips in a pen of twelve overlap in their touch targets", () => {
    const count = 12;
    const points = Array.from({ length: count }, (_, index) =>
      chipPlacement(ANCHOR, index, count),
    );
    for (let a = 0; a < count; a += 1) {
      for (let b = a + 1; b < count; b += 1) {
        const dx = Math.abs(points[a]!.x - points[b]!.x);
        const dy = Math.abs(points[a]!.y - points[b]!.y);
        // Targets are CHIP_WIDTH wide and CHIP_HIT_AREA tall, centred on each chip.
        const overlapX = dx < CHIP_WIDTH;
        const overlapY = dy < CHIP_HIT_AREA;
        expect(overlapX && overlapY, `chips ${a} and ${b}`).toBe(false);
      }
    }
  });

  it("keeps a lone chip (a garden bed with one planting) hanging below its anchor", () => {
    const only = chipPlacement(ANCHOR, 0, 1);
    expect(only).toEqual({ x: ANCHOR.x, y: ANCHOR.y + 14 });
  });
});

describe("map controls", () => {
  it("are a full 44px touch target on every density, and stack without overlapping", () => {
    // Regression: the zoom and snap buttons used the density token (36px on a
    // laptop) with a 4px gap, a 40px pitch, so their targets ran into each other.
    expect(CANVAS_CONTROL_SIZE).toBeGreaterThanOrEqual(44);
    expect(CANVAS_CONTROL_PITCH - CANVAS_CONTROL_SIZE).toBe(CANVAS_CONTROL_GAP);
    expect(CANVAS_CONTROL_PITCH).toBeGreaterThanOrEqual(44);
  });
});
