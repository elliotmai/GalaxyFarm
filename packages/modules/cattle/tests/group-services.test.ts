import { describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import {
  catchList,
  farmSteps,
  GNRH_TICKED_FROM,
  gnrhTick,
  groupCattle,
  groupDropOffSchema,
  ownerSteps,
  protocolStepLogSchema,
  protocolTimeline,
  stepDone,
  type GroupFacts,
  type ProtocolStepKey,
  type ProtocolStepLog,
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
  it("is none for full service, CIDR in with its GnRH for own CIDRs, all four for CIDRs and Lutalyse", () => {
    expect(ownerSteps(undefined)).toEqual([]);
    expect(ownerSteps({ service: "full" })).toEqual([]);
    // Whoever puts the CIDR in gives the GnRH that goes with it.
    expect(ownerSteps({ service: "own_cidr" })).toEqual(["cidr_in", "gnrh"]);
    expect(ownerSteps({ service: "own_cidr_lutalyse" })).toEqual([
      "cidr_in",
      "gnrh",
      "cidr_out",
      "lutalyse",
    ]);
    expect(ownerSteps({ service: "on_site" })).toEqual(["cidr_in", "gnrh", "cidr_out", "lutalyse"]);
  });

  it("adds pulling the CIDRs when the owner who put them in pulls them too", () => {
    expect(ownerSteps({ service: "own_cidr", ownerPullsCidrs: true })).toEqual([
      "cidr_in",
      "gnrh",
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

  it("leaves CIDR in and its GnRH to the owners who do them", () => {
    const job = catchList(facts(drops), at(0)).find((entry) => entry.key === "cidr_in+gnrh");
    expect(job?.label).toBe("CIDR in and GnRH");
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
    expect(farmSteps(f, id(10))).toEqual(["cidr_in", "gnrh", "cidr_out", "lutalyse"]);
    expect(farmSteps(f, id(20))).toEqual(["cidr_out", "lutalyse"]);
    expect(farmSteps(f, id(40))).toEqual([]);
  });
});

/**
 * GnRH is a step of its own (AI-R8; build step 3): it goes in with the CIDR
 * on day 0, the catch list asks for it and the bill reads the same tick.
 */
describe("GnRH as a step", () => {
  // A group that starts after the day GnRH got its own tick.
  const later = { id: GROUP, startsOn: new Date(2027, 2, 3, 12), animalIds: [] };
  const on = (day: number, hour = 9) => new Date(2027, 2, 3 + day, hour);
  const tick = (step: ProtocolStepKey, n: number, doneAt: Date) =>
    ({ id: id(60 + n), groupId: GROUP, animalId: id(n), step, doneAt }) as ProtocolStepLog;
  const with_ = (steps: ProtocolStepLog[]): GroupFacts => ({
    ...facts([drop(2, [10, 20])], [cow(10), cow(20)]),
    group: later,
    steps,
  });

  it("is on the day-0 catch with the CIDR, one job for both", () => {
    const jobs = catchList(with_([]), on(0));
    expect(jobs.map((job) => job.key)).toEqual(["cidr_in+gnrh"]);
    const job = jobs[0];
    if (job?.kind !== "steps") throw new Error("expected a steps job");
    expect(job.left(job.cows[0]!)).toEqual(["cidr_in", "gnrh"]);
  });

  it("is still owed by a cow whose CIDR is in and whose shot is not ticked", () => {
    const f = with_([
      tick("cidr_in", 10, on(0)),
      tick("cidr_in", 20, on(0)),
      tick("gnrh", 20, on(0)),
    ]);
    const job = catchList(f, on(1)).find((entry) => entry.key === "cidr_in+gnrh");
    if (job?.kind !== "steps") throw new Error("expected a steps job");
    expect(tags(job.cows)).toEqual(["10"]);
    expect(job.left(job.cows[0]!)).toEqual(["gnrh"]);
    expect(job.late).toBe(true);
    expect(stepDone(f, id(20), "gnrh")?.doneAt).toEqual(on(0));
    expect(stepDone(f, id(10), "gnrh")).toBeUndefined();
  });

  it("reads a CIDR-in tick from before GnRH had one as the shot given with it", () => {
    const before = new Date(GNRH_TICKED_FROM.getTime() - 1);
    const old = tick("cidr_in", 10, before);
    expect(gnrhTick([old], GROUP, id(10))).toBe(old);
    // The day turns at the farm, not in UTC: 7:30 on the last evening of the
    // year in Central time is already 1 January in UTC, and is still old.
    const evening = tick("cidr_in", 10, new Date("2027-01-01T01:30:00Z"));
    expect(gnrhTick([evening], GROUP, id(10))).toBe(evening);
    // On the day itself a CIDR-in tick is only a CIDR-in tick.
    expect(gnrhTick([tick("cidr_in", 10, GNRH_TICKED_FROM)], GROUP, id(10))).toBeUndefined();
    // Her own GnRH tick wins over the old CIDR-in tick.
    const own = tick("gnrh", 10, before);
    expect(gnrhTick([old, own], GROUP, id(10))).toBe(own);
    // Another cow's tick, or another group's, is not hers.
    expect(gnrhTick([old], GROUP, id(20))).toBeUndefined();
    expect(gnrhTick([old], id(2), id(10))).toBeUndefined();
  });

  it("does not ask a group that was underway for a shot it already got", () => {
    // The fixtures at the top of this file are in December 2026.
    const f = { ...facts([drop(2, [10])], [cow(10)]) };
    const ticked = {
      ...f,
      steps: [{ id: id(61), groupId: GROUP, animalId: id(10), step: "cidr_in", doneAt: at(0) }],
    } as GroupFacts;
    expect(catchList(ticked, at(1))).toEqual([]);
  });

  it("is a step the log accepts, and the timeline names it", () => {
    const parsed = protocolStepLogSchema.safeParse({
      id: id(61),
      propertyId: id(80),
      createdAt: on(0),
      updatedAt: on(0),
      groupId: GROUP,
      animalId: id(10),
      step: "gnrh",
      doneAt: on(0),
    });
    expect(parsed.success).toBe(true);
    expect(protocolTimeline(later)[0]?.label).toBe("CIDR in and GnRH");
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
        cows: [{ animalId: id(10), semenSource: "neighbor" }],
      }).success,
    ).toBe(false);
  });

  it("still reads an older drop-off with none of it", () => {
    expect(groupDropOffSchema.safeParse(base).success).toBe(true);
  });
});
