import { describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import { countLabels, type CountWanted } from "@/app/_components/place-plan";

const want = (
  id: string,
  x: number,
  y: number,
  count: number,
  more: Partial<CountWanted> = {},
): CountWanted => ({
  id: id as Ulid,
  name: id,
  at: { x, y },
  count,
  late: false,
  roomy: false,
  ...more,
});

describe("the counts written on the plan", () => {
  it("writes every count when the places stand apart", () => {
    const labels = countLabels([want("a", 40, 40, 0), want("b", 140, 40, 6)]);
    expect(labels.map((label) => label.id).sort()).toEqual(["a", "b"]);
  });

  it("leaves off a 0 that would land on a count", () => {
    const labels = countLabels([want("empty", 100, 50, 0), want("full", 106, 52, 6)]);
    expect(labels.map((label) => label.id)).toEqual(["full"]);
  });

  it("never leaves off a count of somebody, even on top of another", () => {
    const labels = countLabels([want("two", 100, 50, 2), want("six", 104, 52, 6)]);
    expect(labels.map((label) => label.id)).toEqual(["six", "two"]);
  });

  it("keeps a late place's count when it is 0", () => {
    const labels = countLabels([
      want("late", 100, 50, 0, { late: true }),
      want("full", 104, 52, 6),
    ]);
    expect(labels.map((label) => label.id).sort()).toEqual(["full", "late"]);
  });

  it("names a roomy place and sets its count under the name", () => {
    const [label] = countLabels([want("East pasture", 100, 60, 4, { roomy: true })]);
    expect(label).toMatchObject({ named: true, y: 66 });
  });

  it("drops the name, not the count, when the name would land on a count", () => {
    // The neighbor's count sits where this place's name would go.
    const labels = countLabels([
      want("South paddock", 100, 60, 2, { roomy: true }),
      want("neighbor", 100, 49, 9),
    ]);
    const paddock = labels.find((label) => label.id === "South paddock");
    expect(paddock).toMatchObject({ named: false, y: 60 });
  });

  it("leaves off a 0 that would land on a name already written", () => {
    const labels = countLabels([
      want("East pasture", 100, 60, 4, { roomy: true }),
      want("strip", 100, 48, 0),
    ]);
    expect(labels.map((label) => label.id)).toEqual(["East pasture"]);
  });
});
