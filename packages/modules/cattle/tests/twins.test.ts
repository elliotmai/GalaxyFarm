import { describe, expect, it } from "vitest";

import { animalSchema, type Animal, type Ulid } from "@galaxy-farm/core";

import { calvingFor, pedigreeDam, serviceFor } from "../src/domain/breeding-record.js";
import {
  birthOf,
  calfIdsOf,
  calvesOf,
  calvingInterval,
  calvingRecordSchema,
  producedLiveCalf,
  twinFromCalving,
  unmarkedCalves,
  type CalvingRecord,
} from "../src/domain/calving-record.js";
import { earlyCalfDeaths } from "../src/domain/risks.js";
import { weaningCandidates } from "../src/domain/weaning-watch.js";

/**
 * Twins (CATTLE-R3): two calves on one calving.
 *
 * The rule under every case here is that twins are one calving. One cow, one
 * day, one service answered, and a second calf that carries only what is its
 * own. Anything that counts calvings must still count one, and anything that
 * asks who calved a calf must find both.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const CALVED = new Date("2026-11-22T04:00:00Z");

const calving = (over: Partial<CalvingRecord> = {}): CalvingRecord => ({
  id: id(10),
  propertyId: id(0),
  createdAt: CALVED,
  updatedAt: CALVED,
  damId: id(2),
  date: CALVED,
  calvingEase: 1,
  birthType: "natural",
  vigor: "vigorous",
  calfSex: "female",
  assisted: false,
  ...over,
});

const context = { propertyId: id(0), ownership: "own" as const, tagNumber: "602P" };

describe("a calving with a second calf", () => {
  it("is accepted with only the twin's own facts", () => {
    const parsed = calvingRecordSchema.safeParse(
      calving({ twin: { vigor: "weak", sex: "male", birthWeightLb: 61 } }),
    );
    expect(parsed.success).toBe(true);
  });

  it("refuses a twin with no vigor, or a weight no calf has", () => {
    expect(calvingRecordSchema.safeParse(calving({ twin: {} as never })).success).toBe(false);
    expect(
      calvingRecordSchema.safeParse(calving({ twin: { vigor: "vigorous", birthWeightLb: 400 } }))
        .success,
    ).toBe(false);
  });

  it("lists the first calf first and marks the second", () => {
    const calves = calvesOf(
      calving({
        birthWeightLb: 70,
        calfAnimalId: id(20),
        twin: { vigor: "slow", sex: "male", birthWeightLb: 64, animalId: id(21) },
      }),
    );

    expect(calves.map((calf) => calf.second)).toEqual([false, true]);
    expect(calves.map((calf) => calf.birthWeightLb)).toEqual([70, 64]);
    expect(calves.map((calf) => calf.sex)).toEqual(["female", "male"]);
  });

  it("is one calf for an ordinary calving", () => {
    expect(calvesOf(calving())).toHaveLength(1);
  });

  it("names every animal it made, and none it did not", () => {
    expect(calfIdsOf(calving())).toEqual([]);
    expect(calfIdsOf(calving({ calfAnimalId: id(20) }))).toEqual([id(20)]);
    // The first was stillborn, so only the twin is an animal.
    expect(
      calfIdsOf(calving({ vigor: "stillborn", twin: { vigor: "vigorous", animalId: id(21) } })),
    ).toEqual([id(21)]);
  });

  it("gives each twin its own birth weight", () => {
    const record = calving({
      birthWeightLb: 70,
      calfAnimalId: id(20),
      twin: { vigor: "vigorous", birthWeightLb: 64, animalId: id(21) },
    });

    expect(birthOf(record, id(20))?.birthWeightLb).toBe(70);
    expect(birthOf(record, id(21))?.birthWeightLb).toBe(64);
    expect(birthOf(record, id(99))).toBeUndefined();
  });
});

describe("whether the calving left a live calf", () => {
  it("is yes when either twin lived", () => {
    expect(producedLiveCalf(calving({ vigor: "stillborn", twin: { vigor: "weak" } }))).toBe(true);
    expect(producedLiveCalf(calving({ twin: { vigor: "stillborn" } }))).toBe(true);
  });

  it("is no when both were stillborn", () => {
    expect(producedLiveCalf(calving({ vigor: "stillborn", twin: { vigor: "stillborn" } }))).toBe(
      false,
    );
  });
});

describe("the second calf's draft", () => {
  const twins = calving({ twin: { vigor: "vigorous", sex: "male", birthWeightLb: 64 } });

  it("is a calf of the same cow, born the same day, with its own sex and weight", () => {
    const draft = twinFromCalving(twins, { externalId: id(3) }, context);

    expect(draft?.animal.dob).toEqual(CALVED);
    expect(draft?.animal.sex).toBe("male");
    expect(draft?.animal.tagNumber).toBe("602P");
    expect(draft?.pedigree.damId).toBe(id(2));
    expect(draft?.pedigree.sireExternalId).toBe(id(3));
    expect(draft?.birthWeightLb).toBe(64);
  });

  it("is one the animal schema accepts", () => {
    const draft = twinFromCalving(twins, {}, context);
    const parsed = animalSchema.safeParse({
      ...draft?.animal,
      id: id(21),
      createdAt: CALVED,
      updatedAt: CALVED,
    });
    expect(parsed.success).toBe(true);
  });

  it("is nothing for a single calf, a stillborn twin, or a twin already made", () => {
    expect(twinFromCalving(calving(), {}, context)).toBeUndefined();
    expect(twinFromCalving(calving({ twin: { vigor: "stillborn" } }), {}, context)).toBeUndefined();
    expect(
      twinFromCalving(calving({ twin: { vigor: "vigorous", animalId: id(21) } }), {}, context),
    ).toBeUndefined();
  });
});

describe("twins are one calving", () => {
  const breeding = {
    id: id(5),
    propertyId: id(0),
    createdAt: CALVED,
    updatedAt: CALVED,
    damId: id(2),
    method: "AI" as const,
    date: new Date("2026-02-14T00:00:00Z"),
  };
  const twins = calving({
    breedingRecordId: id(5),
    calfAnimalId: id(20),
    twin: { vigor: "vigorous", animalId: id(21) },
  });

  it("answers its service once, and leaves no service to answer again", () => {
    expect(calvingFor([twins], breeding)).toBe(twins);
    expect(
      serviceFor([breeding], id(2), new Date("2026-11-23T00:00:00Z"), [twins]),
    ).toBeUndefined();
  });

  it("is not two calvings a day apart from each other", () => {
    // A second record for the twin would have read as an interval of nothing.
    expect(calvingInterval([twins], id(2))).toBeUndefined();
  });

  it("puts both calves on the cow who calved them", () => {
    const animal = (calfId: Ulid): Animal =>
      ({
        id: calfId,
        species: "cattle",
        sex: "female",
        status: "active",
        dob: new Date("2026-11-22T04:00:00Z"),
      }) as Animal;

    const found = weaningCandidates({
      animals: [animal(id(20)), animal(id(21))],
      profiles: [],
      calvings: [twins],
      asOf: new Date("2027-03-01T12:00:00Z"),
    });

    expect(found.map((candidate) => candidate.damId)).toEqual([id(2), id(2)]);
  });

  it("counts each twin lost, not each calving", () => {
    const lost = earlyCalfDeaths({
      animals: [],
      profiles: [],
      breedings: [],
      health: [],
      calvings: [calving({ vigor: "stillborn", twin: { vigor: "stillborn" } })],
      now: new Date("2026-12-01T12:00:00Z"),
    } as never);

    expect(lost).toHaveLength(1);
    expect(lost[0]?.detail).toBe("Has lost 2 calves inside their first month.");
  });
});

describe("the dam on a calf's papers", () => {
  it("is the cow who calved, for a natural or an AI service", () => {
    expect(pedigreeDam(id(2), undefined)).toBe(id(2));
    expect(pedigreeDam(id(2), { method: "AI" })).toBe(id(2));
  });

  it("is the donor, for an embryo whose donor is named", () => {
    expect(pedigreeDam(id(2), { method: "ET", embryoDonorId: id(7) })).toBe(id(7));
  });

  it("is left blank for an embryo with no donor named", () => {
    // The recipient carried the calf and is not its mother.
    expect(pedigreeDam(id(2), { method: "ET" })).toBeUndefined();
  });
});

describe("a calf made before its calving was marked", () => {
  const dam = id(1);
  const born = new Date("2026-11-22T18:00:00Z");
  const calf = (n: number, dob: Date) => ({ id: id(n), species: "cattle" as const, dob });
  const profile = (n: number, of: Ulid) => ({
    animalId: id(n),
    dam: { kind: "animal", id: of },
  });

  it("is found by its dam and its birthday when no calving names it", () => {
    const left = unmarkedCalves(
      { date: born },
      {
        damId: dam,
        animals: [calf(11, born), calf(12, born)],
        profiles: [profile(11, dam), profile(12, dam)],
        calvings: [{ calfAnimalId: id(12) }],
      },
    );
    expect(left.map((animal) => animal.id)).toEqual([id(11)]);
  });

  it("gives both twins, the one made first first", () => {
    const left = unmarkedCalves(
      { date: born },
      {
        damId: dam,
        animals: [calf(14, born), calf(13, born)],
        profiles: [profile(13, dam), profile(14, dam)],
        calvings: [],
      },
    );
    expect(left.map((animal) => animal.id)).toEqual([id(13), id(14)]);
  });

  it("leaves out another cow's calf, another day's calf and a twin a calving names", () => {
    const left = unmarkedCalves(
      { date: born },
      {
        damId: dam,
        animals: [calf(15, born), calf(16, new Date("2026-11-20T18:00:00Z")), calf(17, born)],
        profiles: [profile(15, id(2)), profile(16, dam), profile(17, dam)],
        calvings: [{ twin: { animalId: id(17) } }],
      },
    );
    expect(left).toEqual([]);
  });

  it("finds nothing when the calf's papers name no dam", () => {
    // An embryo with no donor on file: nothing ties an animal to this calving.
    expect(
      unmarkedCalves(
        { date: born },
        { damId: undefined, animals: [calf(18, born)], profiles: [], calvings: [] },
      ),
    ).toEqual([]);
  });
});
