import { describe, expect, it } from "vitest";

import { animalSchema, type Ulid } from "@galaxy-farm/core";

import {
  DEFAULT_GESTATION_DAYS,
  breedingRecordSchema,
  breedingsFor,
  calvingWindow,
  daysBred,
  awaitingCalving,
  calvingFor,
  groupOf,
  isSuperseded,
  cameBackOpen,
  markedToCull,
  needsRebreeding,
  serviceGroups,
  standingServices,
  describeGestation,
  gestationLength,
  hasCalved,
  isInCalvingWindow,
  namesASire,
  sireUnknown,
  ourBreedings,
  pregCheckDaysEarly,
  pregCheckDue,
  projectedDueDate,
  serviceFor,
  type BreedingRecord,
  type ServiceGroup,
} from "../src/domain/breeding-record.js";
import {
  calfFromCalving,
  calvingInterval,
  daysSinceLastCalving,
  calvingRecordSchema,
  calfSequencesIn,
  calfTag,
  nextCalfSequence,
  producedLiveCalf,
  suggestedCalfTag,
  yearLetter,
  type CalvingRecord,
} from "../src/domain/calving-record.js";

/**
 * Breeding and calving (spec §5.2).
 *
 * The dates in here are the farm's real ones. Andromeda was bred by AI on
 * 14 February 2026 to ZNT Montego Bay; at the spec's flat 283-day gestation
 * (§12 decision 2) that is 24 November 2026, and the watch opens on the 10th.
 * If these tests ever disagree with `docs/property-layout.md`, one of the two
 * is wrong and it matters which.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const AT = new Date("2026-08-11T12:00:00Z");
const BRED_ON = new Date("2026-02-14T00:00:00Z");

const breeding = (over: Partial<BreedingRecord> = {}): BreedingRecord => ({
  id: id(1),
  propertyId: id(0),
  createdAt: AT,
  updatedAt: AT,
  damId: id(2),
  method: "AI",
  sireExternalId: id(3),
  date: BRED_ON,
  ...over,
});

describe("projectedDueDate", () => {
  it("puts Andromeda on 24 November 2026", () => {
    // The date the whole of Phase 1 is racing. 14 Feb + 283 days.
    expect(projectedDueDate(breeding())).toEqual(new Date("2026-11-24T00:00:00Z"));
  });

  it("uses the flat 283 days §12 decision 2 settled on", () => {
    expect(DEFAULT_GESTATION_DAYS).toBe(283);
  });

  it("lets one record override the default without moving anyone else's", () => {
    expect(projectedDueDate(breeding({ gestationDays: 280 }))).toEqual(
      new Date("2026-11-21T00:00:00Z"),
    );
  });

  it("follows the property setting when the record says nothing", () => {
    expect(projectedDueDate(breeding(), 285)).toEqual(new Date("2026-11-26T00:00:00Z"));
  });
});

describe("calvingWindow", () => {
  it("opens on 10 November, a fortnight before she is due", () => {
    // docs/property-layout.md states this date. Two places, one answer.
    expect(calvingWindow(breeding()).from).toEqual(new Date("2026-11-10T00:00:00Z"));
  });

  it("closes a fortnight after, half-open at the far end", () => {
    // Half-open so a cow calving on 8 December is still inside her window that
    // morning rather than having dropped out of it at midnight.
    expect(calvingWindow(breeding()).to).toEqual(new Date("2026-12-09T00:00:00Z"));
  });
});

describe("isInCalvingWindow", () => {
  it("is false in August and true on the day it opens", () => {
    expect(isInCalvingWindow(breeding(), AT)).toBe(false);
    expect(isInCalvingWindow(breeding(), new Date("2026-11-10T06:00:00Z"))).toBe(true);
  });

  it("stops watching a cow confirmed open", () => {
    // A cow that came back open is not about to calve. Leaving her on the
    // dashboard for a month teaches people to ignore the card.
    const open = breeding({
      pregCheck: { date: new Date("2026-04-01"), result: "open", method: "ultrasound" },
    });

    expect(isInCalvingWindow(open, new Date("2026-11-15"))).toBe(false);
  });

  it("keeps watching a cow confirmed bred", () => {
    const bred = breeding({
      pregCheck: { date: new Date("2026-04-01"), result: "bred", method: "ultrasound" },
    });

    expect(isInCalvingWindow(bred, new Date("2026-11-15"))).toBe(true);
  });
});

describe("daysBred", () => {
  it("says how far along she is, which is how the watch alert reads", () => {
    // §6's example: "Dolly is at day 279".
    expect(daysBred(breeding(), new Date("2026-11-20T00:00:00Z"))).toBe(279);
  });
});

describe("pregCheckDue", () => {
  it("waits for the earliest date the method is reliable", () => {
    // 35 days for ultrasound. Checking early reads open on a bred cow, and
    // that is the expensive direction — she gets sold or re-bred.
    expect(pregCheckDue(breeding())).toEqual(new Date("2026-03-21T00:00:00Z"));
    expect(pregCheckDue(breeding(), "palpation")).toEqual(new Date("2026-03-31T00:00:00Z"));
  });

  it("stops asking once she has been checked", () => {
    const checked = breeding({
      pregCheck: { date: new Date("2026-03-25"), result: "bred", method: "ultrasound" },
    });

    expect(pregCheckDue(checked)).toBeUndefined();
  });

  it("keeps asking after an inconclusive check", () => {
    const recheck = breeding({
      pregCheck: { date: new Date("2026-03-25"), result: "recheck", method: "ultrasound" },
    });

    expect(pregCheckDue(recheck)).toBeDefined();
  });

  it("uses the farm's day for its method when it has set one", () => {
    const days = { blood: 28, ultrasound: 40, palpation: 50 };
    expect(pregCheckDue(breeding(), "blood", days)).toEqual(new Date("2026-03-14T00:00:00Z"));
    expect(pregCheckDue(breeding(), "ultrasound", days)).toEqual(new Date("2026-03-26T00:00:00Z"));
  });
});

describe("pregCheckDaysEarly", () => {
  const bredOn = new Date("2026-02-14T00:00:00Z");

  it("says how many days short of the method's day a check was", () => {
    // Ultrasound reads from day 35, 2026-03-21.
    expect(pregCheckDaysEarly(bredOn, new Date("2026-03-11T00:00:00Z"), "ultrasound")).toBe(10);
  });

  it("says nothing on or after the method's day", () => {
    expect(
      pregCheckDaysEarly(bredOn, new Date("2026-03-21T00:00:00Z"), "ultrasound"),
    ).toBeUndefined();
    expect(
      pregCheckDaysEarly(bredOn, new Date("2026-04-01T00:00:00Z"), "palpation"),
    ).toBeUndefined();
  });

  it("does not call the method's own day early across a clock change", () => {
    // Noon CST to noon CDT: 35 days less one hour.
    expect(
      pregCheckDaysEarly(
        new Date("2026-02-14T18:00:00Z"),
        new Date("2026-03-21T17:00:00Z"),
        "ultrasound",
      ),
    ).toBeUndefined();
  });

  it("counts calendar days, not hours", () => {
    // Bred late on the 14th, checked early on day 35: on time.
    expect(
      pregCheckDaysEarly(new Date(2026, 1, 14, 23, 0), new Date(2026, 2, 21, 6, 0), "ultrasound"),
    ).toBeUndefined();
    // Bred early on the 14th, checked late on day 34: a day early.
    expect(
      pregCheckDaysEarly(new Date(2026, 1, 14, 6, 0), new Date(2026, 2, 20, 22, 0), "ultrasound"),
    ).toBe(1);
  });

  it("follows the farm's days", () => {
    const days = { blood: 30, ultrasound: 30, palpation: 45 };
    expect(
      pregCheckDaysEarly(bredOn, new Date("2026-03-16T00:00:00Z"), "ultrasound", days),
    ).toBeUndefined();
  });
});

describe("breedingRecordSchema", () => {
  it("accepts the real record", () => {
    expect(breedingRecordSchema.safeParse(breeding()).success).toBe(true);
  });

  it("still reads a check stored as visual, as palpation", () => {
    const parsed = breedingRecordSchema.safeParse({
      ...breeding(),
      pregCheck: { date: new Date("2026-04-01"), result: "open", method: "visual" },
    });
    expect(parsed.success).toBe(true);
    expect(parsed.success ? parsed.data.pregCheck?.method : undefined).toBe("palpation");
  });

  it("keeps the decision on an open check", () => {
    const parsed = breedingRecordSchema.safeParse({
      ...breeding(),
      pregCheck: {
        date: new Date("2026-04-01"),
        result: "open",
        method: "ultrasound",
        decision: "cull",
      },
    });
    expect(parsed.success ? parsed.data.pregCheck?.decision : undefined).toBe("cull");
  });

  it("saves a natural service naming no bull at all, with the sire unknown", () => {
    // Eli, 2026-12-07: bred with no bull picked is saved and flagged, and the
    // due date still shows.
    const record = {
      ...breeding(),
      method: "natural" as const,
      sireExternalId: undefined,
    };
    const result = breedingRecordSchema.safeParse(record);
    expect(result.success).toBe(true);
    expect(sireUnknown(record)).toBe(true);
    expect(projectedDueDate(record).getTime()).toBeGreaterThan(record.date.getTime());
  });

  it("takes a natural service by a bull who is only named", () => {
    // A leased bull, or the neighbor's over the fence. There is no record of
    // him here and the cow is still bred.
    const result = breedingRecordSchema.safeParse({
      ...breeding(),
      method: "natural",
      sireExternalId: undefined,
      sireName: "Nichols Legacy G151",
    });
    expect(result.success).toBe(true);
  });

  it("saves an AI breeding that says nothing about the sire, flagged unknown", () => {
    // Nothing at all, not even a name: the calf is pedigreed later, when the
    // sire is picked. Refusing it left a cow bred with no due date anywhere.
    const record = {
      ...breeding(),
      sireExternalId: undefined,
      semenInventoryId: undefined,
    };
    expect(breedingRecordSchema.safeParse(record).success).toBe(true);
    expect(sireUnknown(record)).toBe(true);
  });

  it("takes an AI breeding whose sire is only a name", () => {
    // The commonest AI on this farm: semen bought and thawed the same morning,
    // or a cow bred at somebody else's place and phoned in. Requiring a straw
    // in our tank or an ancestor on file made those unrecordable, and an
    // unrecorded service is a due date nobody is watching.
    const result = breedingRecordSchema.safeParse({
      ...breeding(),
      sireExternalId: undefined,
      semenInventoryId: undefined,
      sireName: "ZNT Montego Bay",
    });
    expect(result.success).toBe(true);
  });

  it("does not count a blank name as an answer", () => {
    const record = {
      ...breeding(),
      sireExternalId: undefined,
      semenInventoryId: undefined,
      sireName: "   ",
    };
    expect(sireUnknown(record)).toBe(true);
  });

  it("accepts an AI breeding identified by the straw alone", () => {
    const result = breedingRecordSchema.safeParse({
      ...breeding(),
      sireExternalId: undefined,
      semenInventoryId: id(9),
    });
    expect(result.success).toBe(true);
  });

  it("refuses a pregnancy check dated before the breeding", () => {
    const result = breedingRecordSchema.safeParse({
      ...breeding(),
      pregCheck: { date: new Date("2026-01-01"), result: "bred", method: "blood" },
    });
    expect(result.success).toBe(false);
  });
});

describe("namesASire", () => {
  it("takes any one of the four ways of saying who he was", () => {
    expect(namesASire({ bullId: id(4) })).toBe(true);
    expect(namesASire({ semenInventoryId: id(9) })).toBe(true);
    expect(namesASire({ sireExternalId: id(3) })).toBe(true);
    expect(namesASire({ sireName: "ZNT Montego Bay" })).toBe(true);
  });

  it("is false when nothing names him", () => {
    expect(namesASire({})).toBe(false);
    expect(namesASire({ sireName: "" })).toBe(false);
  });
});

describe("serviceFor", () => {
  const february = breeding({ id: id(10), date: BRED_ON });
  const may = breeding({ id: id(11), date: new Date("2026-05-20") });

  it("credits the service that preceded the birth", () => {
    // Picked by "most recent before the birth", not by whichever projection
    // lands closest: a cow calving three weeks early still calved to the
    // service that bred her.
    const found = serviceFor([february, may], id(2), new Date("2026-11-03"));
    expect(found?.id).toBe(id(11));
  });

  it("ignores a service recorded after the calf was on the ground", () => {
    const found = serviceFor([february, may], id(2), new Date("2026-03-01"));
    expect(found?.id).toBe(id(10));
  });

  it("says nothing rather than guessing when no service predates the birth", () => {
    expect(serviceFor([february], id(2), new Date("2026-01-01"))).toBeUndefined();
  });
});

describe("breedingsFor", () => {
  it("returns one dam's breedings, newest first", () => {
    const mine = breeding({ id: id(12), date: new Date("2026-05-20") });
    const hers = breeding({ id: id(13), damId: id(99) });

    expect(breedingsFor([hers, breeding(), mine], id(2)).map((r) => r.id)).toEqual([id(12), id(1)]);
  });
});

// ---------------------------------------------------------------- calving

const calving = (over: Partial<CalvingRecord> = {}): CalvingRecord => ({
  id: id(20),
  propertyId: id(0),
  createdAt: AT,
  updatedAt: AT,
  damId: id(2),
  breedingRecordId: id(1),
  date: new Date("2026-11-22T04:00:00Z"),
  calvingEase: 1,
  birthType: "natural",
  vigor: "vigorous",
  calfSex: "female",
  birthWeightLb: 78,
  assisted: false,
  ...over,
});

describe("the link between a breeding and its calving", () => {
  // Andromeda, bred 14 February, calved 22 November — day 281, two days early.
  const her = calving();

  it("finds the calving by the id the flow wrote", () => {
    expect(calvingFor([her], breeding())?.id).toBe(id(20));
    expect(hasCalved([her], breeding())).toBe(true);
  });

  it("matches an unlinked calving of the same cow inside a real gestation", () => {
    // Recorded before the flow wrote the id, or entered on a device that never
    // saw the breeding. The cow, the order and the length are all that is left
    // to go on, and together they are enough.
    const orphan = calving({ breedingRecordId: undefined });

    expect(calvingFor([orphan], breeding())?.id).toBe(id(20));
  });

  it("will not claim a calving too far from the service to be its calf", () => {
    // 200 days after the service is not that service's calf. Guessing that it
    // is would close out a breeding the cow is still carrying.
    const early = calving({ breedingRecordId: undefined, date: new Date("2026-09-02") });

    expect(calvingFor([early], breeding())).toBeUndefined();
  });

  it("leaves a calving that already names another service alone", () => {
    // Two breedings both claiming one calf is worse than one showing none.
    const other = calving({ breedingRecordId: id(11) });

    expect(calvingFor([other], breeding())).toBeUndefined();
  });

  it("takes a cow off the watch once she has calved", () => {
    const inWindow = new Date("2026-11-23T06:00:00Z");

    expect(isInCalvingWindow(breeding(), inWindow)).toBe(true);
    expect(awaitingCalving([breeding()], [], inWindow)).toHaveLength(1);
    // She calved yesterday. A card telling somebody to get up at 2am for a cow
    // with a calf at side is the alert people learn to ignore.
    expect(awaitingCalving([breeding()], [her], inWindow)).toEqual([]);
  });
});

describe("serviceFor and the calvings already on file", () => {
  it("passes over a service that has already produced a calf", () => {
    // One service, one calf. Without this a second calving on a cow with one
    // breeding on file is credited to the service that answered the first.
    const answered = calving();
    const later = new Date("2027-01-05");

    expect(serviceFor([breeding()], id(2), later)?.id).toBe(id(1));
    expect(serviceFor([breeding()], id(2), later, [answered])).toBeUndefined();
  });
});

describe("serviceGroups", () => {
  // She was bred on 14 February, came back open on 25 March, and was re-bred
  // on 6 April — to a different bull, by a different method, which is the
  // ordinary shape of it.
  const first = breeding({
    id: id(1),
    date: BRED_ON,
    pregCheck: { date: new Date("2026-03-25"), result: "open", method: "ultrasound" },
  });
  const second = breeding({
    id: id(11),
    date: new Date("2026-04-06"),
    method: "natural",
    sireExternalId: undefined,
    bullId: id(4),
  });

  it("puts both services of one pregnancy under one attempt", () => {
    const [group, ...rest] = serviceGroups([first, second]);

    expect(rest).toEqual([]);
    expect(group?.services.map((service) => service.id)).toEqual([id(1), id(11)]);
  });

  it("stands on the last service, whatever the first one said", () => {
    // The re-breeding answers the first service. Two due dates three weeks
    // apart on one cow is the thing this prevents.
    expect(serviceGroups([first, second])[0]?.standing.id).toBe(id(11));
    expect(isSuperseded(first, [first, second])).toBe(true);
    expect(isSuperseded(second, [first, second])).toBe(false);
    expect(standingServices([first, second]).map((record) => record.id)).toEqual([id(11)]);
  });

  it("does not care that the bull or the method changed", () => {
    const [group] = serviceGroups([first, second]);

    expect(group?.services.map((service) => service.method)).toEqual(["AI", "natural"]);
  });

  it("starts a new attempt after she calves", () => {
    // Bred, calved, bred again: two attempts, not one long one.
    const her = calving({ breedingRecordId: id(11), date: new Date("2027-01-12") });
    const nextYear = breeding({ id: id(12), date: new Date("2027-03-20") });
    const groups = serviceGroups([first, second, nextYear], [her]);

    expect(groups).toHaveLength(2);
    expect(groups.map((group) => group.services.length)).toEqual([1, 2]);
    expect(groupOf(groups, second)?.calving?.id).toBe(id(20));
  });

  it("starts a new attempt after a rest longer than a gestation", () => {
    // No calving on file, and 400 days between services. Either she calved and
    // nobody wrote it down or she was rested — she was not still chasing the
    // February pregnancy.
    const muchLater = breeding({ id: id(13), date: new Date("2027-05-20") });
    const groups = serviceGroups([first, muchLater]);

    expect(groups).toHaveLength(2);
  });

  it("keeps one cow's attempts off another's", () => {
    const otherCow = breeding({ id: id(14), damId: id(5), date: new Date("2026-04-08") });
    const groups = serviceGroups([first, second, otherCow]);

    expect(groups).toHaveLength(2);
    expect(groups.find((group) => group.damId === id(5))?.services).toHaveLength(1);
  });

  it("names the cows waiting to be bred again", () => {
    // Her last service came back open and nothing has been done about it.
    expect(needsRebreeding(serviceGroups([first])[0] as ServiceGroup)).toBe(true);
    // Re-bred: no longer on the list.
    expect(needsRebreeding(serviceGroups([first, second])[0] as ServiceGroup)).toBe(false);
  });

  it("moves a cow marked to cull off the re-breed list and onto the cull list", () => {
    const culled = breeding({
      ...first,
      pregCheck: { ...first.pregCheck!, decision: "cull" },
    });
    const group = serviceGroups([culled])[0] as ServiceGroup;
    expect(cameBackOpen(group)).toBe(true);
    expect(needsRebreeding(group)).toBe(false);
    expect(markedToCull(group)).toBe(true);
    // Re-bred after all: on neither list.
    const rebred = serviceGroups([culled, second])[0] as ServiceGroup;
    expect(cameBackOpen(rebred)).toBe(false);
    expect(markedToCull(rebred)).toBe(false);
  });

  it("keeps a superseded service off the calving watch", () => {
    // The February service projects 24 November all by itself. She is carrying
    // to the April one, and the November window is for a pregnancy that never
    // happened.
    const inFirstWindow = new Date("2026-11-15T08:00:00Z");

    expect(isInCalvingWindow(first, inFirstWindow)).toBe(false); // confirmed open
    const noCheck = breeding({ id: id(1), date: BRED_ON });
    expect(isInCalvingWindow(noCheck, inFirstWindow)).toBe(true);
    // Even with no preg check recorded at all, the re-breeding is what says
    // the first service failed.
    expect(awaitingCalving([noCheck, second], [], inFirstWindow)).toEqual([]);
  });
});

describe("gestationLength", () => {
  it("says how long she actually carried", () => {
    expect(gestationLength(breeding(), calving())).toBe(281);
  });

  it("refuses a calving dated before the service", () => {
    expect(gestationLength(breeding(), calving({ date: new Date("2026-01-01") }))).toBeUndefined();
  });
});

describe("describeGestation", () => {
  it("says how far off the projection she is", () => {
    expect(describeGestation(breeding(), new Date("2026-11-22T04:00:00Z"))).toBe(
      "Day 281 — 2 days early.",
    );
    expect(describeGestation(breeding(), new Date("2026-11-25T04:00:00Z"))).toBe(
      "Day 284 — 1 day late.",
    );
  });

  it("says so when she calved on the day", () => {
    expect(describeGestation(breeding(), new Date("2026-11-24T00:00:00Z"))).toBe(
      "Day 283, exactly her projected date.",
    );
  });

  it("does not report a negative gestation at a mistyped date", () => {
    expect(describeGestation(breeding(), new Date("2026-01-01"))).toMatch(/before she was bred/);
  });
});

describe("calvingRecordSchema", () => {
  it("accepts an unassisted calving", () => {
    expect(calvingRecordSchema.safeParse(calving()).success).toBe(true);
  });

  it("refuses an assisted calving recorded as ease 1", () => {
    // Ease 1 means unassisted by definition; the two disagreeing is a mis-tap
    // that would skew any calving-ease summary built on either field.
    const result = calvingRecordSchema.safeParse({ ...calving(), assisted: true });
    expect(result.success).toBe(false);
  });

  it("refuses a birth weight that is obviously a mature weight", () => {
    expect(calvingRecordSchema.safeParse({ ...calving(), birthWeightLb: 780 }).success).toBe(false);
  });
});

describe("calfFromCalving", () => {
  const context = { propertyId: id(0), ownership: "own" as const, tagNumber: "601P" };

  it("creates the calf with the dam's calving date as its birthday", () => {
    const draft = calfFromCalving(calving(), { externalId: id(3) }, context);

    expect(draft?.animal.dob).toEqual(new Date("2026-11-22T04:00:00Z"));
    expect(draft?.animal.dobIsEstimate).toBe(false);
    expect(draft?.animal.species).toBe("cattle");
  });

  it("wires the pedigree to the dam and the service sire", () => {
    // The point of the whole flow: nobody types a sire the app already knows.
    const draft = calfFromCalving(calving(), { externalId: id(3) }, context);

    expect(draft?.pedigree.damId).toBe(id(2));
    expect(draft?.pedigree.sireExternalId).toBe(id(3));
  });

  it("starts the calf at safety level 1, not the dam's", () => {
    // §5.1 elevates the *dam* after calving, not the calf. Inheriting her
    // level would flag a newborn as something a helper must not approach.
    expect(calfFromCalving(calving(), {}, context)?.animal.safetyLevel).toBe(1);
  });

  it("tags the calf but does not name it", () => {
    // Forcing a name at birth produces a herd of "Calf 3"s nobody renames. A
    // tag is different — it is what actually goes in the ear.
    const draft = calfFromCalving(calving(), {}, context);
    expect(draft?.animal.name).toBeUndefined();
    expect(draft?.animal.tagNumber).toBe("601P");
  });

  it("produces a calf the animal schema will actually accept", () => {
    // The test that was missing. Every assertion above reads a field off the
    // draft, so none of them noticed that the draft had neither a name nor a
    // tag and `animalSchema` requires one — the calf was unsaveable, and the
    // first real calving would have been what discovered it.
    const draft = calfFromCalving(calving(), { externalId: id(3) }, context);
    const now = new Date("2026-11-22T05:00:00Z");

    const parsed = animalSchema.safeParse({
      ...draft?.animal,
      id: id(50),
      createdAt: now,
      updatedAt: now,
    });

    expect(parsed.success).toBe(true);
  });

  it("creates nothing for a stillbirth", () => {
    // The calving is still recorded — it matters to the dam's history — but
    // there is no animal.
    expect(calfFromCalving(calving({ vigor: "stillborn" }), {}, context)).toBeUndefined();
  });

  it("refuses to create the calf twice", () => {
    // Running the flow again after a dropped connection must not produce twins.
    expect(calfFromCalving(calving({ calfAnimalId: id(30) }), {}, context)).toBeUndefined();
  });

  it("carries the owner through for a client calf", () => {
    const draft = calfFromCalving(
      calving(),
      {},
      {
        propertyId: id(0),
        ownership: "client",
        ownerId: id(40),
        tagNumber: "601P",
      },
    );

    expect(draft?.animal.ownership).toBe("client");
    expect(draft?.animal.ownerId).toBe(id(40));
  });

  it("carries the birth weight so it can be logged as a weight record", () => {
    expect(calfFromCalving(calving(), {}, context)?.birthWeightLb).toBe(78);
  });
});

describe("producedLiveCalf", () => {
  it.each([
    ["vigorous", true],
    ["slow", true],
    ["weak", true],
    ["stillborn", false],
  ] as const)("%s → %s", (vigor, expected) => {
    expect(producedLiveCalf({ vigor })).toBe(expected);
  });
});

describe("calvingInterval", () => {
  it("measures the gap between her last two calvings", () => {
    const first = calving({ id: id(21), date: new Date("2025-11-20") });
    const second = calving({ id: id(22), date: new Date("2026-11-22") });

    expect(calvingInterval([first, second], id(2))).toBe(367);
  });

  it("says nothing for a first-calf heifer", () => {
    expect(calvingInterval([calving()], id(2))).toBeUndefined();
  });

  it("gives each calving its own gap, and none to her first", () => {
    const first = calving({ id: id(21), date: new Date("2025-11-20") });
    const second = calving({ id: id(22), date: new Date("2026-11-22") });

    expect(daysSinceLastCalving([first, second], first)).toBeUndefined();
    expect(daysSinceLastCalving([first, second], second)).toBe(367);
  });
});

describe("yearLetter", () => {
  it("puts 2026 at P, which is the year this farm is calving", () => {
    // The anchor for the whole system. Off by one here and every tag on the
    // farm is wrong by a year.
    expect(yearLetter(2026)).toBe("P");
  });

  it("skips I, O, Q and V", () => {
    // Unreadable on a tag at arm's length in a chute: I and O read as 1 and 0,
    // Q is a smudged O, V is a bent U.
    const cycle = Array.from({ length: 22 }, (_, offset) => yearLetter(2013 + offset)).join("");

    expect(cycle).toBe("ABCDEFGHJKLMNPRSTUWXYZ");
    for (const skipped of ["I", "O", "Q", "V"]) {
      expect(cycle).not.toContain(skipped);
    }
  });

  it("runs the years either side of 2026 in order", () => {
    expect(yearLetter(2025)).toBe("N");
    expect(yearLetter(2027)).toBe("R");
  });

  it("wraps after twenty-two years rather than running off the end", () => {
    expect(yearLetter(2035)).toBe(yearLetter(2013));
    expect(yearLetter(2012)).toBe("Z");
  });
});

describe("calfTag", () => {
  it("builds the farm's format: year digit, calf number, year letter", () => {
    expect(calfTag(2026, 1)).toBe("601P");
    expect(calfTag(2026, 12)).toBe("612P");
  });

  it("pads a single-digit calf number", () => {
    // 61P and 601P are different tags, and a farm reading a column of them
    // wants the digits to line up.
    expect(calfTag(2026, 7)).toBe("607P");
  });

  it("does not truncate past ninety-nine calves", () => {
    // This farm will not have a hundred calves for years, but silently
    // wrapping to 600P would put two animals in the same tag.
    expect(calfTag(2026, 100)).toBe("6100P");
  });
});

describe("calfSequencesIn", () => {
  it("reads back the numbers already issued this year", () => {
    expect(calfSequencesIn(["601P", "603P", "602P"], 2026)).toEqual([1, 3, 2]);
  });

  it("ignores tags from other years", () => {
    // 501N is last year's. Counting it would skip a number this year.
    expect(calfSequencesIn(["601P", "501N", "705R"], 2026)).toEqual([1]);
  });

  it("ignores a tag in somebody else's format", () => {
    // A bought-in animal wears whatever it arrived in.
    expect(calfSequencesIn(["601P", "Andromeda", "14", undefined], 2026)).toEqual([1]);
  });

  it("accepts a lower-case tag, because somebody will type one", () => {
    expect(calfSequencesIn(["601p"], 2026)).toEqual([1]);
  });
});

describe("nextCalfSequence", () => {
  it("starts at one on an empty year", () => {
    expect(nextCalfSequence([], 2026)).toBe(1);
  });

  it("takes the highest already used and adds one", () => {
    expect(nextCalfSequence(["601P", "602P", "603P"], 2026)).toBe(4);
  });

  it("does not reuse a number when a calf has been removed", () => {
    // Highest-plus-one rather than count-plus-one. Two animals wearing 603P
    // is a problem that surfaces at weaning, when nobody can tell which
    // weight belongs to which calf.
    expect(nextCalfSequence(["601P", "603P"], 2026)).toBe(4);
  });
});

describe("suggestedCalfTag", () => {
  const bornOn = new Date("2026-11-22T04:00:00Z");

  it("suggests 601P for the first calf of 2026", () => {
    expect(suggestedCalfTag([], bornOn)).toBe("601P");
  });

  it("counts only the calves already tagged this year", () => {
    expect(suggestedCalfTag(["601P", "602P", "501N", "Andromeda"], bornOn)).toBe("603P");
  });

  it("does not count a stillbirth, because a stillbirth never gets a tag", () => {
    // Structural rather than a special case, and worth pinning: `calfFromCalving`
    // returns undefined for a stillborn calf, so no Animal is created, so no
    // tag is ever issued — and the number it would have taken is still free
    // for the next live calf. A stillbirth that consumed 602P would leave a
    // gap in the year's tags that nobody could account for later.
    const stillborn = calfFromCalving(
      calving({ vigor: "stillborn" }),
      {},
      {
        propertyId: id(0),
        ownership: "own" as const,
        tagNumber: "602P",
      },
    );
    expect(stillborn).toBeUndefined();

    // One live calf on the ground and one stillbirth recorded: the next calf
    // is 602P, not 603P.
    expect(suggestedCalfTag(["601P"], bornOn)).toBe("602P");
  });
});

describe("ourBreedings", () => {
  it("drops customers' cows and keeps ours and unknown dams", () => {
    const ours = "01KDVDNA00WG3QBZK6TE2N9XH5" as Ulid;
    const theirs = "01KH7FX1PX64J71SY9BCJ56VT2" as Ulid;
    const unknown = "01KGJGAFWB4ED0SQRX3EW3R987" as Ulid;
    const records = [{ damId: ours }, { damId: theirs }, { damId: unknown }];
    const animals = [
      { id: ours, ownership: "own" },
      { id: theirs, ownership: "client" },
    ];

    expect(ourBreedings(records, animals).map((record) => record.damId)).toEqual([ours, unknown]);
  });
});
