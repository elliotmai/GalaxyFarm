import { describe, expect, it } from "vitest";

import { flockPickerLabels } from "../lib/flock-labels.js";

const at = new Date("2026-03-04T12:00:00Z");
const flock = (id: string, name: string, openingCount: number, createdAt = at) =>
  ({ id, name, openingCount, createdAt }) as never;

describe("flockPickerLabels", () => {
  it("keeps a name as it is when no other flock shares it", () => {
    const labels = flockPickerLabels([flock("a", "Layers", 12), flock("b", "Pullets", 6)]);
    expect(labels.get("a")).toBe("Layers");
    expect(labels.get("b")).toBe("Pullets");
  });

  it("adds the head count when two flocks share a name", () => {
    const labels = flockPickerLabels([flock("a", "Layers", 12), flock("b", "layers ", 30)]);
    expect(labels.get("a")).toBe("Layers, 12 head");
    expect(labels.get("b")).toBe("layers, 30 head");
  });

  it("falls back to the start date when name and head count both tie", () => {
    const later = new Date("2026-09-01T12:00:00Z");
    const labels = flockPickerLabels([
      flock("a", "Layers", 12, at),
      flock("b", "Layers", 12, later),
    ]);
    expect(labels.get("a")).toBe("Layers, started Mar 4, 2026");
    expect(labels.get("b")).toBe("Layers, started Sep 1, 2026");
  });

  it("tells apart two flocks with the same name and start date by their ids", () => {
    const labels = flockPickerLabels([
      flock("01ARZ3NDEKTSV4RRFFQ69G5FAA", "Layers", 12, at),
      flock("01ARZ3NDEKTSV4RRFFQ69G5FBB", "Layers", 12, at),
    ]);
    const first = labels.get("01ARZ3NDEKTSV4RRFFQ69G5FAA");
    const second = labels.get("01ARZ3NDEKTSV4RRFFQ69G5FBB");
    expect(first).toBe("Layers, started Mar 4, 2026, #5FAA");
    expect(second).toBe("Layers, started Mar 4, 2026, #5FBB");
    expect(first).not.toBe(second);
  });
});
