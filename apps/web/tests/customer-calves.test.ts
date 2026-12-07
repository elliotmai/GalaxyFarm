import { describe, expect, it } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";
import type { CattleProfile } from "@galaxy-farm/module-cattle";

import {
  calvesHere,
  calvesHereCountByOwner,
  groupCalvesByDam,
  presentCowIds,
  weaningLine,
} from "../lib/customer-calves.js";
import { calfBornDraft } from "../lib/customer-draft.js";

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ALICE = "01ARZ3NDEKTSV4RRFFQ69G5FA1" as Ulid;
const BOB = "01ARZ3NDEKTSV4RRFFQ69G5FB1" as Ulid;
const COW_A = "01ARZ3NDEKTSV4RRFFQ69G5FC1" as Ulid;
const COW_B = "01ARZ3NDEKTSV4RRFFQ69G5FD1" as Ulid;
const BULL = "01ARZ3NDEKTSV4RRFFQ69G5FE1" as Ulid;
const CALF_1 = "01ARZ3NDEKTSV4RRFFQ69G5FF1" as Ulid;
const CALF_2 = "01ARZ3NDEKTSV4RRFFQ69G5FF2" as Ulid;
const CALF_3 = "01ARZ3NDEKTSV4RRFFQ69G5FF3" as Ulid;

const ASOF = new Date("2027-03-10T12:00:00Z");
const daysBefore = (days: number) => new Date(ASOF.getTime() - days * 86_400_000);

function animal(overrides: Partial<Animal> & { id: Ulid }): Animal {
  return {
    propertyId: PROPERTY,
    createdAt: ASOF,
    updatedAt: ASOF,
    species: "cattle",
    status: "active",
    ownership: "client",
    ownerId: ALICE,
    sex: "female",
    safetyLevel: 1,
    photoKeys: [],
    ...overrides,
  } as Animal;
}

function profile(animalId: Ulid, extra: Partial<CattleProfile> = {}): CattleProfile {
  return {
    id: `P-${animalId}` as Ulid,
    propertyId: PROPERTY,
    createdAt: ASOF,
    updatedAt: ASOF,
    animalId,
    breedComposition: [],
    geneticTests: [],
    registrations: [],
    ...extra,
  } as CattleProfile;
}

const cowA = animal({ id: COW_A, tagNumber: "75", color: "Green", name: "Pearl" });
const cowB = animal({ id: COW_B, tagNumber: "76", color: "Green" });
const bull = animal({
  id: BULL,
  sex: "male",
  ownership: "own",
  ownerId: undefined,
  tagNumber: "9000",
  name: "Hank",
});

const calfOne = animal({
  id: CALF_1,
  sex: "female",
  tagNumber: "77",
  dob: daysBefore(40),
  name: "Winnie",
});
const calfTwo = animal({
  id: CALF_2,
  sex: "male",
  tagNumber: undefined,
  color: "Black",
  dob: daysBefore(130),
});
const calfOther = animal({ id: CALF_3, ownerId: BOB, tagNumber: "80", dob: daysBefore(20) });

const animals = [cowA, cowB, bull, calfOne, calfTwo, calfOther];
const profiles = [
  profile(CALF_1, { dam: { kind: "animal", id: COW_A }, sire: { kind: "animal", id: BULL } }),
  profile(CALF_2, { dam: { kind: "animal", id: COW_B } }),
  profile(CALF_3, { dam: { kind: "animal", id: COW_B } }),
];
const weights = [{ animalId: CALF_1, context: "birth" as const }];

describe("calvesHere", () => {
  it("lists only this customer's calves that are on the farm, each under its dam", () => {
    const calves = calvesHere({ animals, profiles, weights, asOf: ASOF, ownerId: ALICE });
    expect(calves.map((calf) => calf.id)).toEqual([CALF_2, CALF_1]);
    expect(calves.every((calf) => calf.ownerId === ALICE)).toBe(true);
  });

  it("drops a calf that has gone home", () => {
    const gone = { ...calfOne, status: "departed" as const };
    const calves = calvesHere({
      animals: [cowA, gone],
      profiles: [profile(CALF_1, { dam: { kind: "animal", id: COW_A } })],
      asOf: ASOF,
      ownerId: ALICE,
    });
    expect(calves).toEqual([]);
  });

  it("names the sire and the dam, and says so when the sire is not on file", () => {
    const calves = calvesHere({ animals, profiles, weights, asOf: ASOF, ownerId: ALICE });
    const winnie = calves.find((calf) => calf.id === CALF_1);
    const unknown = calves.find((calf) => calf.id === CALF_2);
    expect(winnie?.sire).toBe("Hank 9000");
    expect(winnie?.damLabel).toBe("Pearl 75");
    expect(unknown?.sire).toBeUndefined();
    expect(unknown?.flags).toContain("sire_unknown");
  });

  it("sets the flags a farm needs to act on", () => {
    const calves = calvesHere({ animals, profiles, weights, asOf: ASOF, ownerId: ALICE });
    const winnie = calves.find((calf) => calf.id === CALF_1);
    const unknown = calves.find((calf) => calf.id === CALF_2);
    // Winnie has a tag and a birth weight, but is not weaned yet.
    expect(winnie?.flags).toEqual(["not_yet_weaned"]);
    // The second calf has no tag and no birth weight on file, and no sire.
    expect(unknown?.flags).toEqual(
      expect.arrayContaining(["not_yet_weaned", "needs_tag", "needs_birth_weight", "sire_unknown"]),
    );
  });

  it("reads readiness from the weaning watch: 120 days to be ready, 150 to be off", () => {
    const calves = calvesHere({ animals, profiles, weights, asOf: ASOF, ownerId: ALICE });
    const unknown = calves.find((calf) => calf.id === CALF_2);
    expect(unknown?.ageDays).toBe(130);
    expect(unknown?.daysUntilReady).toBe(-10);
    expect(unknown?.mustGoBy?.getTime()).toBe(daysBefore(130).getTime() + 150 * 86_400_000);
    expect(weaningLine(unknown!)).toBe("Ready to wean now");
    const winnie = calves.find((calf) => calf.id === CALF_1);
    expect(weaningLine(winnie!)).toBe("Ready to wean in 80 days");
  });

  it("stops counting a calf past a year old, the weaning watch's own line", () => {
    const old = animal({ id: CALF_1, dob: daysBefore(400) });
    expect(
      calvesHere({
        animals: [cowA, old],
        profiles: [profile(CALF_1, { dam: { kind: "animal", id: COW_A } })],
        asOf: ASOF,
      }),
    ).toEqual([]);
  });

  it("shows a calf as weaned once its profile carries the date", () => {
    const calves = calvesHere({
      animals,
      profiles: [
        profile(CALF_1, { dam: { kind: "animal", id: COW_A }, weanedOn: daysBefore(5) }),
        ...profiles.slice(1),
      ],
      asOf: ASOF,
      ownerId: ALICE,
    });
    const winnie = calves.find((calf) => calf.id === CALF_1);
    expect(winnie?.flags).not.toContain("not_yet_weaned");
    expect(weaningLine(winnie!)).toMatch(/^Weaned /);
  });
});

describe("grouping and counts", () => {
  it("groups the calves under their cow, cows in tag order", () => {
    const calves = calvesHere({ animals, profiles, weights, asOf: ASOF, ownerId: ALICE });
    const groups = groupCalvesByDam(calves);
    // Cow 76 (no name) sorts before Pearl (cow 75) only by the tag rule below.
    expect(groups.map((group) => group.damLabel)).toEqual(["76", "Pearl 75"]);
    expect(groups.map((group) => group.calves.map((calf) => calf.id))).toEqual([
      [CALF_2],
      [CALF_1],
    ]);
  });

  it("labels a calf whose dam is not on file as such", () => {
    const orphan = animal({ id: CALF_1, dob: daysBefore(10) });
    const groups = groupCalvesByDam(
      calvesHere({
        animals: [orphan],
        profiles: [],
        calvings: [{ damId: COW_A, calfAnimalId: CALF_1 }],
        asOf: ASOF,
        ownerId: ALICE,
      }),
    );
    expect(groups[0]?.damLabel).toBe("No dam on file");
  });

  it("counts each customer's calves on the farm, for the customers list", () => {
    // Every dam on this list is here, so every calf is here.
    const presentIds = new Set([COW_A, COW_B]);
    const counts = calvesHereCountByOwner({ animals, profiles, weights, asOf: ASOF, presentIds });
    expect(counts.get(ALICE)).toBe(2);
    expect(counts.get(BOB)).toBe(1);
  });

  it("uses a calving record for the dam of a calf the profile does not name", () => {
    const calves = calvesHere({
      animals: [cowA, animal({ id: CALF_1, dob: daysBefore(3) })],
      profiles: [],
      calvings: [{ damId: COW_A, calfAnimalId: CALF_1 }],
      asOf: ASOF,
      ownerId: ALICE,
    });
    expect(calves[0]?.damId).toBe(COW_A);
  });
});

describe("the calf-born note", () => {
  it("says the facts and never claims a sex or a weight the farm did not record", () => {
    const draft = calfBornDraft({
      ownerName: "Edwin Ruiz",
      damName: "Green 75",
      bornOn: "Mar 9, 2027",
      calfName: "Black, no tag yet",
    });
    expect(draft.subject).toBe("Calf born: Green 75");
    expect(draft.body).toContain("Green 75 calved on Mar 9, 2027. Her calf is Black, no tag yet.");
    expect(draft.body).not.toMatch(/bull|heifer|pounds|lb/i);
    expect(draft.body.startsWith("Hi Edwin,")).toBe(true);
  });

  it("names the sex when it is known", () => {
    const draft = calfBornDraft({
      ownerName: "Edwin Ruiz",
      damName: "Green 75",
      bornOn: "Mar 9, 2027",
      calfName: "77",
      sex: "heifer",
    });
    expect(draft.body).toContain("Her heifer calf is 77.");
  });
});

describe("a calf at side is here when her dam is", () => {
  const base = {
    animals: [cowA, calfOne],
    profiles: [profile(CALF_1, { dam: { kind: "animal", id: COW_A } })],
    asOf: ASOF,
  };

  it("is here while her dam is on a present drop-off, and at home when she is not", () => {
    const here = calvesHere({ ...base, presentIds: new Set([COW_A]) });
    expect(here[0]?.here).toBe(true);
    const home = calvesHere({ ...base, presentIds: new Set([COW_B]) });
    expect(home[0]?.here).toBe(false);
    expect(calvesHere(base)[0]?.here).toBe(false);
  });

  it("counts for the customers list only the calves whose dam is here", () => {
    const counts = calvesHereCountByOwner({ ...base, presentIds: new Set([COW_B]) });
    expect(counts.get(ALICE)).toBeUndefined();
    const counted = calvesHereCountByOwner({ ...base, presentIds: new Set([COW_A]) });
    expect(counted.get(ALICE)).toBe(1);
  });

  it("takes the birth date from the calving when the calf has none on file", () => {
    const undated = animal({ id: CALF_1, sex: "female", dob: undefined, tagNumber: "602P" });
    const [calf] = calvesHere({
      animals: [cowA, undated],
      profiles: [profile(CALF_1, { dam: { kind: "animal", id: COW_A } })],
      calvings: [{ damId: COW_A, calfAnimalId: CALF_1, date: daysBefore(30) }],
      asOf: ASOF,
    });
    expect(calf?.bornOn?.getTime()).toBe(daysBefore(30).getTime());
    expect(calf?.ageDays).toBe(30);
  });
});

describe("presentCowIds", () => {
  it("lists the cows on drop-offs that are here and not yet picked up", () => {
    const drop = (extra: Record<string, unknown>) =>
      ({
        droppedOffOn: daysBefore(2),
        animalIds: [COW_A, COW_B],
        ...extra,
      }) as never;
    const present = presentCowIds(
      [
        drop({}),
        drop({ pickedUpOn: daysBefore(1), animalIds: [COW_B] }),
        drop({ droppedOffOn: daysBefore(-3), animalIds: [CALF_3] }),
      ],
      ASOF,
    );
    expect([...present].sort()).toEqual([COW_A, COW_B].sort());
  });
});
