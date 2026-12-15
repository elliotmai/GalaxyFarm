import { describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import {
  dropHead,
  unidentifiedHead,
  breedingBatches,
  breedingGroupSchema,
  breedingRecordSchema,
  catchList,
  currentBreeding,
  currentGroup,
  groupCattle,
  heatWatchStart,
  needsBred,
  openHeat,
  phaseOf,
  pickupsDue,
  protocolTimeline,
  cowPickedUpOn,
  cowsStillHere,
  markCowsPickedUp,
  pickUpTally,
  unmarkCowsPickedUp,
  type GroupFacts,
  isFinished,
  liveGroups,
} from "../src/index.js";

/**
 * The breeding group, as the farm runs it: CIDRs in on Wednesday 2 December,
 * out with the Lutalyse on the 9th, bred on heat over the 11th to the 13th.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const GROUP = id(1);
const DROP = id(2);
const at = (day: number, hour = 9) => new Date(2026, 11, 2 + day, hour);
const group = { id: GROUP, startsOn: new Date(2026, 11, 2, 12), animalIds: [id(40), id(41)] };

const cow = (n: number, tag: string, status: "boarding" | "active" | "departed" = "boarding") => ({
  id: id(n),
  tagNumber: tag,
  name: undefined,
  status,
  ownership: status === "active" ? ("own" as const) : ("client" as const),
  ownerId: undefined,
});

const animals = [
  cow(10, "12"),
  cow(11, "7"),
  cow(12, "3", "departed"),
  cow(40, "40", "active"),
  cow(41, "Andy", "active"),
];

const facts = (over: Partial<GroupFacts> = {}): GroupFacts => ({
  group,
  dropOffs: [
    {
      id: DROP,
      groupId: GROUP,
      ownerId: id(90),
      animalIds: [id(10), id(11), id(12)],
      pickUpOn: new Date(2026, 11, 20, 12),
      pickedUpOn: undefined,
    },
  ],
  animals,
  steps: [],
  heats: [],
  // Andy was bred last spring with no calving logged (calf at side): in the group, she is open.
  breedings: [
    {
      id: id(60),
      damId: id(41),
      date: new Date(2026, 4, 1),
      groupId: undefined,
      pregCheck: undefined,
    },
  ],
  calvings: [],
  ...over,
});

describe("the protocol's days", () => {
  it("runs before, CIDR, heat watch, breeding, after", () => {
    expect(phaseOf(group, at(-1)).phase).toBe("before");
    expect(phaseOf(group, at(0)).phase).toBe("cidr");
    expect(phaseOf(group, at(7)).phase).toBe("heat_watch");
    expect(phaseOf(group, at(9)).phase).toBe("breeding");
    expect(phaseOf(group, at(12)).phase).toBe("after");
  });

  it("picks the group underway over one coming, and skips closed ones", () => {
    const next = { startsOn: new Date(2027, 0, 6), closedOn: undefined };
    const closed = { startsOn: new Date(2026, 11, 1), closedOn: new Date(2026, 11, 3) };
    const now = { startsOn: group.startsOn, closedOn: undefined };
    expect(currentGroup([next, closed, now], at(3))).toBe(now);
  });

  it("keeps the older group while it is still being bred, when a new one starts", () => {
    const older = { startsOn: group.startsOn, closedOn: undefined };
    const newer = { startsOn: at(9), closedOn: undefined };
    expect(currentGroup([newer, older], at(10))).toBe(older);
  });
});

describe("a finished group", () => {
  const id = "01G0000000000000000000GRP1" as Ulid;
  const mine = { id, startsOn: group.startsOn, closedOn: undefined };
  const drop = (patch: object) => ({
    groupId: id,
    animalIds: ["a" as Ulid],
    cows: undefined,
    pickedUpOn: undefined,
    ...patch,
  });

  it("is not finished while the breeding days are not past", () => {
    expect(isFinished(mine, [], at(11))).toBe(false);
  });

  it("is finished from day 12 when no customer cattle are still here", () => {
    expect(isFinished(mine, [], at(12))).toBe(true);
    expect(isFinished(mine, [drop({ pickedUpOn: at(12) })], at(13))).toBe(true);
  });

  it("stays live while a customer cow, or head not yet identified, is on the place", () => {
    expect(isFinished(mine, [drop({})], at(20))).toBe(false);
    expect(isFinished(mine, [drop({ animalIds: [], expectedHead: 2 })], at(20))).toBe(false);
  });

  it("ignores other groups' drop-offs and is finished when closed by hand", () => {
    const other = drop({ groupId: "01G0000000000000000000GRP2" as Ulid });
    expect(isFinished(mine, [other], at(12))).toBe(true);
    expect(isFinished({ ...mine, closedOn: at(2) }, [drop({})], at(3))).toBe(true);
  });

  it("drops out of the live list and the current pick", () => {
    expect(liveGroups([mine], at(12), [])).toEqual([]);
    expect(currentGroup([mine], at(12), [])).toBeUndefined();
    expect(currentGroup([mine], at(12), [drop({})])).toBe(mine);
  });
});

describe("who is in the group", () => {
  it("is the drop-offs' cows still here and the farm's own listed, by tag", () => {
    expect(groupCattle(facts()).map((c) => c.tagNumber)).toEqual(["7", "12", "40", "Andy"]);
  });

  it("counts the group, not every animal on file", () => {
    const herd = Array.from({ length: 300 }, (_, n) => cow(100 + n, String(100 + n)));
    expect(groupCattle(facts({ animals: [...animals, ...herd] }))).toHaveLength(4);
  });
});

describe("the day heat checks start", () => {
  it("is one day on the timeline and on Today when the shot goes in on its day", () => {
    const shot = {
      id: id(70),
      groupId: GROUP,
      animalId: id(40),
      step: "lutalyse",
      doneAt: at(7, 15),
    };
    const watch = protocolTimeline(group).find((step) => step.label === "Heat watch")?.from;
    const fromShot = heatWatchStart(facts({ steps: [shot as never] }));
    expect(watch?.toDateString()).toBe(new Date(2026, 11, 11).toDateString());
    expect(fromShot?.toDateString()).toBe(watch?.toDateString());
  });
});

describe("the catch list", () => {
  it("has CIDR in and GnRH on day 0 for everybody in the group, even one bred before", () => {
    const jobs = catchList(facts(), at(0));
    expect(jobs.map((job) => job.label)).toEqual(["CIDR in and GnRH"]);
    expect(jobs[0]?.cows.map((c) => (c as { tagNumber: string }).tagNumber)).toEqual([
      "7",
      "12",
      "40",
      "Andy",
    ]);
  });

  it("makes CIDR out and Lutalyse one catch on day 7, and drops a cow once both are done", () => {
    const done = (step: "cidr_in" | "cidr_out" | "lutalyse", n: number) => ({
      id: id(70 + n),
      groupId: GROUP,
      animalId: id(n),
      step,
      doneAt: at(7),
    });
    const steps = [10, 11, 40].map((n) => done("cidr_in", n));
    const jobs = catchList(
      facts({ steps: [...steps, done("cidr_out", 10), done("lutalyse", 10)] }),
      at(7),
    );
    const job = jobs.find((j) => j.key === "cidr_out+lutalyse");
    expect(job?.label).toBe("CIDR out and Lutalyse");
    expect(job?.cows.map((c) => (c as { tagNumber: string }).tagNumber)).toEqual([
      "7",
      "40",
      "Andy",
    ]);
  });

  it("lists a pick-up from its day", () => {
    expect(pickupsDue(facts(), new Date(2026, 11, 19)).length).toBe(0);
    expect(pickupsDue(facts(), new Date(2026, 11, 20, 8)).map((c) => c.tagNumber)).toEqual([
      "7",
      "12",
    ]);
  });
});

describe("who needs bred", () => {
  it("puts a standing heat first and says breed twelve hours after it was first seen", () => {
    const heats = [
      { id: id(80), animalId: id(11), observedAt: at(9, 6), intensity: "strong" as const },
      { id: id(81), animalId: id(10), observedAt: at(9, 7), intensity: "standing" as const },
    ];
    const shotSteps = [
      {
        id: id(79),
        groupId: GROUP,
        animalId: id(10),
        step: "lutalyse" as const,
        doneAt: at(7, 15),
      },
    ];
    const { inHeat, watch } = needsBred(facts({ heats, steps: shotSteps }), at(9, 10));
    expect(inHeat.map((h) => h.cow.tagNumber)).toEqual(["12", "7"]);
    expect(inHeat[0]?.breedBy).toEqual(at(9, 19));
    expect(watch.map((c) => c.tagNumber)).toEqual(["40", "Andy"]);
  });

  it("watches nobody until the Lutalyse is marked given, then from the morning two days after", () => {
    expect(needsBred(facts(), at(9, 10)).watch).toEqual([]);
    const shot = [
      {
        id: id(79),
        groupId: GROUP,
        animalId: id(10),
        step: "lutalyse" as const,
        doneAt: at(7, 15),
      },
    ];
    expect(needsBred(facts({ steps: shot }), at(8, 10)).watch).toEqual([]);
    expect(needsBred(facts({ steps: shot }), at(9, 6)).watch.length).toBe(4);
  });

  it("watches an owner's cows from the Friday they arrive, with no shot marked, and never ours", () => {
    const own = facts({
      dropOffs: [
        {
          ...facts().dropOffs[0]!,
          service: "own_cidr_lutalyse",
          droppedOffOn: at(9, 14),
        },
      ],
    });
    // Nothing is marked given, so our cows (40, Andy) are not watched.
    expect(needsBred(own, at(9, 6)).watch.map((c) => c.tagNumber)).toEqual(["7", "12"]);
    // Their cows are on neither of the farm's step jobs.
    const owned = catchList(own, at(9, 9))
      .filter((job) => job.kind === "steps")
      .flatMap((job) => job.cows.map((c) => c.tagNumber));
    expect([...new Set(owned)]).toEqual(["40", "Andy"]);
    // Dropped off early, they still start on the Friday.
    const early = facts({
      dropOffs: [{ ...own.dropOffs[0]!, droppedOffOn: at(5, 14) }],
    });
    expect(needsBred(early, at(8, 10)).watch).toEqual([]);
  });

  it("drops a cow bred in this group", () => {
    const breedings = [
      ...facts().breedings,
      { id: id(61), damId: id(40), date: at(10), groupId: GROUP, pregCheck: undefined },
    ];
    const shot = [
      {
        id: id(79),
        groupId: GROUP,
        animalId: id(10),
        step: "lutalyse" as const,
        doneAt: at(7, 15),
      },
    ];
    expect(
      needsBred(facts({ breedings, steps: shot }), at(10, 12)).watch.map((c) => c.tagNumber),
    ).toEqual(["7", "12", "Andy"]);
  });
});

describe("bred, and no longer bred", () => {
  it("lasts until she calves", () => {
    const bred = [{ damId: id(41), date: new Date(2026, 1, 1), pregCheck: undefined }];
    expect(currentBreeding(id(41), bred, [])).toBeDefined();
    expect(
      currentBreeding(id(41), bred, [{ damId: id(41), date: new Date(2026, 10, 12) }]),
    ).toBeUndefined();
  });

  it("ends on an open pregnancy check", () => {
    const bred = [
      {
        damId: id(41),
        date: new Date(2026, 1, 1),
        pregCheck: {
          date: new Date(2026, 2, 15),
          result: "open" as const,
          method: "palpation" as const,
        },
      },
    ];
    expect(currentBreeding(id(41), bred, [])).toBeUndefined();
  });

  it("brings a calved cow back into the catch list", () => {
    const calvings = [{ damId: id(41), date: new Date(2026, 10, 1) }];
    const jobs = catchList(facts({ calvings }), at(0));
    expect(jobs[0]?.cows.length).toBe(4);
  });
});

describe("the records", () => {
  it("lets a breeding leave the sire out, flagged unknown (Eli, 2026-12-07)", () => {
    const base = {
      id: id(62),
      propertyId: id(99),
      createdAt: at(0),
      updatedAt: at(0),
      damId: id(10),
      method: "AI" as const,
      date: at(10),
    };
    expect(breedingRecordSchema.safeParse({ ...base, groupId: GROUP }).success).toBe(true);
    expect(breedingRecordSchema.safeParse(base).success).toBe(true);
  });

  it("needs a name for a group", () => {
    const base = {
      id: GROUP,
      propertyId: id(99),
      createdAt: at(0),
      updatedAt: at(0),
      startsOn: at(0),
    };
    expect(breedingGroupSchema.safeParse({ ...base, name: " " }).success).toBe(false);
    expect(breedingGroupSchema.safeParse({ ...base, name: "December group" }).success).toBe(true);
  });
});

describe("breeding batches", () => {
  const hot = (n: number, firstSeen: Date) => ({
    cow: { id: id(n) },
    heat: { first: firstSeen, last: firstSeen, standing: true, count: 1 },
    breedBy: new Date(firstSeen.getTime() + 12 * 3600_000),
  });

  it("puts cows seen a few hours apart in one batch", () => {
    const now = at(10, 7);
    const batches = breedingBatches(
      [hot(1, at(10, 6)), hot(2, at(10, 9)), hot(3, at(10, 11))],
      now,
    );
    expect(batches).toHaveLength(1);
    expect(batches[0]!.cows).toHaveLength(3);
    // Inside every window: after 11 + 6 = 17:00, before 6 + 18 = 24:00.
    expect(batches[0]!.at.getTime()).toBeGreaterThanOrEqual(at(10, 17).getTime());
    expect(batches[0]!.at.getTime()).toBeLessThanOrEqual(at(11, 0).getTime());
  });

  it("splits cows whose windows do not overlap, and misses none", () => {
    const now = at(10, 5);
    const batches = breedingBatches(
      [hot(1, at(10, 4)), hot(2, at(10, 6)), hot(3, at(10, 20)), hot(4, at(11, 1))],
      now,
    );
    expect(batches).toHaveLength(2);
    expect(batches.flatMap((batch) => batch.cows.map((c) => c.cow.id)).sort()).toEqual(
      [id(1), id(2), id(3), id(4)].sort(),
    );
    for (const batch of batches) {
      for (const { heat } of batch.cows) {
        expect(batch.at.getTime()).toBeGreaterThanOrEqual(heat.first.getTime() + 6 * 3600_000);
        expect(batch.at.getTime()).toBeLessThanOrEqual(heat.first.getTime() + 18 * 3600_000);
      }
    }
  });

  it("breeds a cow whose window has closed straight away", () => {
    const now = at(11, 9);
    const [batch] = breedingBatches([hot(1, at(10, 6))], now);
    expect(batch!.late).toBe(true);
    expect(batch!.at.getTime()).toBe(now.getTime());
  });
});

describe("an owner's head in a group", () => {
  it("counts what they said they are bringing until more are identified", () => {
    expect(dropHead({ animalIds: [], expectedHead: 5 })).toBe(5);
    expect(unidentifiedHead({ animalIds: [], expectedHead: 5 })).toBe(5);
    const two = ["01ARZ3NDEKTSV4RRFFQ69G5FAV", "01ARZ3NDEKTSV4RRFFQ69G5FAW"] as never;
    expect(dropHead({ animalIds: two, expectedHead: 5 })).toBe(5);
    expect(unidentifiedHead({ animalIds: two, expectedHead: 5 })).toBe(3);
    // One extra off the trailer counts; older drop-offs have no count.
    expect(dropHead({ animalIds: two, expectedHead: 1 })).toBe(2);
    expect(dropHead({ animalIds: two })).toBe(2);
    expect(unidentifiedHead({ animalIds: two })).toBe(0);
  });
});

describe("a bred cow is not standing", () => {
  const standing = {
    id: id(82),
    animalId: id(40),
    observedAt: at(9, 7),
    intensity: "standing" as const,
  };

  it("shows a standing heat for a cow still open to breeding", () => {
    expect(openHeat(facts({ heats: [standing] }), id(40), at(9, 10))?.standing).toBe(true);
  });

  it("drops the heat once she is bred in this group", () => {
    const breedings = [
      ...facts().breedings,
      { id: id(61), damId: id(40), date: at(9, 9), groupId: GROUP, pregCheck: undefined },
    ];
    expect(openHeat(facts({ heats: [standing], breedings }), id(40), at(9, 10))).toBeUndefined();
  });
});

describe("a pick-up can take some of the cows home", () => {
  const drop = {
    animalIds: [id(10), id(11), id(12)],
    cows: [{ animalId: id(10), calfId: id(70) }, { animalId: id(11) }],
    pickedUpOn: undefined,
  };
  const on = new Date(2026, 11, 9);

  it("keeps one drop-off open, and marks only the cows ticked, each with its own day", () => {
    const marked = markCowsPickedUp(drop, on, [id(10)]);
    expect(marked.pickedUpOn).toBeUndefined();
    expect(marked.cows.find((plan) => plan.animalId === id(10))).toMatchObject({
      calfId: id(70),
      pickedUpOn: on,
    });
    expect(marked.cows.find((plan) => plan.animalId === id(11))?.pickedUpOn).toBeUndefined();
    expect(cowsStillHere({ ...drop, cows: marked.cows })).toEqual([id(11), id(12)]);
  });

  it("is picked up as a whole only when the last cow goes", () => {
    const first = markCowsPickedUp(drop, on, [id(10), id(11)]);
    const last = markCowsPickedUp({ ...drop, cows: first.cows }, on, [id(12)]);
    expect(last.pickedUpOn).toEqual(on);
    expect(cowsStillHere({ ...drop, cows: last.cows, pickedUpOn: last.pickedUpOn })).toEqual([]);
  });

  it("counts the pick-up against every head they are bringing, unidentified ones included", () => {
    // Bringing two, one identified: nothing gone yet, one still to be identified.
    const bringing = { animalIds: [id(10)], cows: [], pickedUpOn: undefined, expectedHead: 2 };
    expect(pickUpTally(bringing)).toEqual({ picked: 0, head: 2, here: 2 });
    // The one identified cow goes home: one of two picked up, one here (the unidentified head).
    const gone = markCowsPickedUp(bringing, on, [id(10)]);
    expect(pickUpTally({ ...bringing, cows: gone.cows })).toEqual({ picked: 1, head: 2, here: 1 });
  });

  it("stays open while a head they said they would bring is not yet identified", () => {
    // Five head expected, four identified: all four go home, the fifth is still out there.
    const short = { ...drop, animalIds: [id(10), id(11), id(12), id(13)], expectedHead: 5 };
    const marked = markCowsPickedUp(short, on, [id(10), id(11), id(12), id(13)]);
    expect(marked.pickedUpOn).toBeUndefined();
    expect(cowsStillHere({ ...short, cows: marked.cows })).toEqual([]);
  });

  it("puts one cow back without touching the others' days", () => {
    const first = markCowsPickedUp(drop, on, [id(10)]);
    const later = new Date(2026, 11, 12);
    const second = markCowsPickedUp({ ...drop, cows: first.cows }, later, [id(11)]);
    const back = unmarkCowsPickedUp({ ...drop, cows: second.cows }, [id(10)]);
    expect(back.pickedUpOn).toBeUndefined();
    expect(cowPickedUpOn({ ...drop, cows: back.cows }, id(10))).toBeUndefined();
    expect(cowPickedUpOn({ ...drop, cows: back.cows }, id(11))).toEqual(later);
  });

  it("reads an older whole pick-up as every cow gone that day", () => {
    const old = { ...drop, pickedUpOn: on, cows: undefined };
    expect(cowsStillHere(old)).toEqual([]);
    const back = unmarkCowsPickedUp(old, [id(11)]);
    expect(cowsStillHere({ ...old, cows: back.cows, pickedUpOn: back.pickedUpOn })).toEqual([
      id(11),
    ]);
  });
});
