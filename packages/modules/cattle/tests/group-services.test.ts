import { describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import {
  catchList,
  farmSteps,
  groupCattle,
  groupDropOffSchema,
  ownerSteps,
  type GroupFacts,
} from "../src/index.js";

/**
 * What the farm does for each owner (Eli, 2026-11-30): everything, or the
 * owner puts the CIDRs in (and maybe pulls them), or the owner does the CIDRs
 * and Lutalyse, or the farm breeds at their place on one day.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const GROUP = id(1);
const at = (day: number, hour = 9) => new Date(2026, 11, 2 + day, hour);
const group = { id: GROUP, startsOn: new Date(2026, 11, 2, 12), animalIds: [] };

const cow = (n: number, status: "boarding" | "expected" = "boarding") => ({
  id: id(n),
  tagNumber: String(n),
  name: undefined,
  status,
  ownership: "client" as const,
  ownerId: undefined,
});

const drop = (n: number, animals: number[], over: Record<string, unknown> = {}) => ({
  id: id(n),
  groupId: GROUP,
  ownerId: id(90 + n),
  animalIds: animals.map(id),
  pickUpOn: undefined,
  pickedUpOn: undefined,
  ...over,
});

const facts = (
  dropOffs: GroupFacts["dropOffs"],
  animals = [cow(10), cow(20), cow(30), cow(40)],
): GroupFacts => ({
  group,
  dropOffs,
  animals,
  steps: [],
  heats: [],
  breedings: [],
  calvings: [],
});

const tags = (cows: readonly unknown[]) => cows.map((c) => (c as { tagNumber: string }).tagNumber);

describe("the steps the owner does", () => {
  it("is none for full service, CIDR in for own CIDRs, all three for CIDRs and Lutalyse", () => {
    expect(ownerSteps(undefined)).toEqual([]);
    expect(ownerSteps({ service: "full" })).toEqual([]);
    expect(ownerSteps({ service: "own_cidr" })).toEqual(["cidr_in"]);
    expect(ownerSteps({ service: "own_cidr_lutalyse" })).toEqual([
      "cidr_in",
      "cidr_out",
      "lutalyse",
    ]);
    expect(ownerSteps({ service: "on_site" })).toEqual(["cidr_in", "cidr_out", "lutalyse"]);
  });

  it("adds pulling the CIDRs when the owner who put them in pulls them too", () => {
    expect(ownerSteps({ service: "own_cidr", ownerPullsCidrs: true })).toEqual([
      "cidr_in",
      "cidr_out",
    ]);
    // Only means anything when they put them in.
    expect(ownerSteps({ service: "full", ownerPullsCidrs: true })).toEqual([]);
  });
});

describe("the catch list, with owners doing some steps", () => {
  const drops = [
    drop(2, [10]),
    drop(3, [20], { service: "own_cidr" }),
    drop(4, [30], { service: "own_cidr", ownerPullsCidrs: true }),
    drop(5, [40], { service: "own_cidr_lutalyse" }),
  ];

  it("leaves CIDR in to the owners who do it", () => {
    const job = catchList(facts(drops), at(0)).find((entry) => entry.key === "cidr_in");
    expect(tags(job?.cows ?? [])).toEqual(["10"]);
  });

  it("pulls CIDRs and gives Lutalyse by service on day 7", () => {
    const job = catchList(facts(drops), at(7)).find((entry) => entry.key === "cidr_out+lutalyse");
    expect(job?.kind).toBe("steps");
    if (job?.kind !== "steps") return;
    // 40's owner does both; 30's owner pulls, so the farm only gives Lutalyse.
    expect(tags(job.cows)).toEqual(["10", "20", "30"]);
    const thirty = job.cows.find((c) => (c as { tagNumber: string }).tagNumber === "30")!;
    expect(job.left(thirty)).toEqual(["lutalyse"]);
  });

  it("says which steps the farm does per cow", () => {
    const f = facts(drops);
    expect(farmSteps(f, id(10))).toEqual(["cidr_in", "cidr_out", "lutalyse"]);
    expect(farmSteps(f, id(40))).toEqual([]);
  });
});

describe("expected cows", () => {
  it("are not in the group until they arrive", () => {
    const f = facts([drop(2, [10, 20])], [cow(10), cow(20, "expected")]);
    expect(tags(groupCattle(f))).toEqual(["10"]);
  });
});

describe("the drop-off record", () => {
  const base = {
    id: id(2),
    propertyId: id(80),
    createdAt: at(0),
    updatedAt: at(0),
    groupId: GROUP,
    ownerId: id(90),
    droppedOffOn: at(0),
    animalIds: [id(10)],
  };

  it("takes a service, a breeding day and place, and each cow's plan", () => {
    const parsed = groupDropOffSchema.safeParse({
      ...base,
      service: "on_site",
      breedingOn: at(10),
      site: "Smith place, FM 1960",
      cows: [
        {
          animalId: id(10),
          sireName: "Deer Valley Growth Fund",
          semenSource: "order",
          calfId: id(11),
        },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  it("refuses a service or semen source it does not know", () => {
    expect(groupDropOffSchema.safeParse({ ...base, service: "half" }).success).toBe(false);
    expect(
      groupDropOffSchema.safeParse({
        ...base,
        cows: [{ animalId: id(10), semenSource: "neighbour" }],
      }).success,
    ).toBe(false);
  });

  it("still reads an older drop-off with none of it", () => {
    expect(groupDropOffSchema.safeParse(base).success).toBe(true);
  });
});
