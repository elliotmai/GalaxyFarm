import { describe, expect, it } from "vitest";

import { composeGuide } from "@galaxy-farm/module-housesitting";
import type {
  Animal,
  ChoreTemplate,
  Contact,
  FeedingPlan,
  Ulid,
  Zone,
  ZoneAssignment,
} from "@galaxy-farm/core";
import type { FeedType } from "@galaxy-farm/module-feed";

import {
  guideChores,
  guideEmergencyContacts,
  guideFeedingPlans,
  guidePeople,
  guidePoisonLine,
  guideSpendingLimit,
  guideVets,
  guideZonesFrom,
} from "../lib/guide-composition.js";

/**
 * What the housesitter guide is built from (spec §5.10).
 *
 * Every test here is about a way the guide could be quietly wrong rather than
 * visibly broken — an animal listed in the pen it left, a chore printed that
 * the app will never raise, a phone number that is not there. The person
 * reading this document has no way to ask a follow-up question.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const on = (day: number) => new Date(Date.UTC(2026, 5, day, 12));
const NOW = on(15);

const zone = (overrides: Partial<Zone> & Pick<Zone, "id" | "name">): Zone =>
  ({
    propertyId: id(0),
    createdAt: on(1),
    updatedAt: on(1),
    type: "pen",
    indoor: false,
    baselineSafetyLevel: 1,
    waterSourceIds: [],
    resting: false,
    active: true,
    ...overrides,
  }) as Zone;

const animal = (overrides: Partial<Animal> & Pick<Animal, "id">): Animal =>
  ({
    propertyId: id(0),
    createdAt: on(1),
    updatedAt: on(1),
    species: "cattle",
    sex: "female",
    dobIsEstimate: false,
    status: "active",
    ownership: "own",
    safetyLevel: 1,
    photoKeys: [],
    ...overrides,
  }) as Animal;

const assignment = (
  overrides: Partial<ZoneAssignment> & Pick<ZoneAssignment, "id" | "animalId" | "zoneId">,
): ZoneAssignment =>
  ({
    propertyId: id(0),
    createdAt: on(1),
    updatedAt: on(1),
    periodFrom: on(1),
    slot: "pasture",
    ...overrides,
  }) as ZoneAssignment;

const contact = (overrides: Partial<Contact> & Pick<Contact, "id" | "name">): Contact =>
  ({
    propertyId: id(0),
    createdAt: on(1),
    updatedAt: on(1),
    tags: [],
    phones: [],
    emails: [],
    ...overrides,
  }) as Contact;

const template = (
  overrides: Partial<ChoreTemplate> & Pick<ChoreTemplate, "id" | "title">,
): ChoreTemplate =>
  ({
    propertyId: id(0),
    createdAt: on(1),
    updatedAt: on(1),
    recurrence: "daily",
    recurrenceDays: [],
    active: true,
    ...overrides,
  }) as ChoreTemplate;

const plan = (overrides: Partial<FeedingPlan> & Pick<FeedingPlan, "id" | "name">): FeedingPlan =>
  ({
    propertyId: id(0),
    createdAt: on(1),
    updatedAt: on(1),
    species: "cattle",
    animalIds: [id(10), id(11)],
    flockIds: [],
    portion: "each",
    lines: [
      {
        feedTypeId: id(50),
        amount: { amount: 12, unit: "lb" },
        frequency: "twice_daily",
        timeOfDay: "morning",
      },
    ],
    active: true,
    ...overrides,
  }) as FeedingPlan;

const feeds = [{ id: id(50), name: "Range cubes" }] as unknown as FeedType[];

describe("guideZonesFrom", () => {
  const NORTH = id(1);
  const BARN = id(2);
  const DOLLY = id(10);

  it("puts an animal in the pen it is in today", () => {
    const zones = guideZonesFrom(
      [zone({ id: NORTH, name: "North Trap" })],
      [assignment({ id: id(20), animalId: DOLLY, zoneId: NORTH })],
      [animal({ id: DOLLY, name: "Dolly", safetyLevel: 4, safetyNotes: "Calf at side" })],
      NOW,
    );

    expect(zones).toHaveLength(1);
    expect(zones[0]?.occupants.map((occupant) => occupant.name)).toEqual(["Dolly"]);
  });

  it("does not list a pet under a pen as well as in its own section", () => {
    // §5.8 gives the pets their own part of the guide, which is where a helper
    // is told about the dog. Printed under a pasture too — off the back of a
    // placement somebody wrote by mis-dragging him on the map — he is a second
    // animal to go and check on, and the pen reads as holding a dog.
    const RUSTY = id(11);
    const zones = guideZonesFrom(
      [zone({ id: NORTH, name: "North Trap" })],
      [
        assignment({ id: id(20), animalId: DOLLY, zoneId: NORTH }),
        assignment({ id: id(22), animalId: RUSTY, zoneId: NORTH }),
      ],
      [
        animal({ id: DOLLY, name: "Dolly" }),
        animal({ id: RUSTY, name: "Rusty", species: "dog", safetyLevel: 4 }),
      ],
      NOW,
    );

    expect(zones[0]?.occupants.map((occupant) => occupant.name)).toEqual(["Dolly"]);
  });

  it("does not list her in the pen she left", () => {
    // The assignment that closed is still on file, because where she was in
    // March is worth keeping. It is not where she is.
    const zones = guideZonesFrom(
      [zone({ id: NORTH, name: "North Trap" }), zone({ id: BARN, name: "Barn" })],
      [
        assignment({ id: id(20), animalId: DOLLY, zoneId: NORTH, periodTo: on(10) }),
        assignment({ id: id(21), animalId: DOLLY, zoneId: BARN, periodFrom: on(10) }),
      ],
      [animal({ id: DOLLY, name: "Dolly" })],
      NOW,
    );

    expect(zones.map((held) => held.name)).toEqual(["Barn"]);
  });

  it("leaves out an empty pen with nothing written on it", () => {
    // A heading with nothing under it is what makes a guide stop being read to
    // the bottom.
    expect(guideZonesFrom([zone({ id: NORTH, name: "North Trap" })], [], [], NOW)).toEqual([]);
  });

  it("keeps an empty pen that has instructions of its own", () => {
    const zones = guideZonesFrom(
      [zone({ id: NORTH, name: "North Trap", customInstructions: "Gate chain, not the latch." })],
      [],
      [],
      NOW,
    );

    expect(zones).toHaveLength(1);
  });

  it("leaves out a zone that has been switched off", () => {
    expect(
      guideZonesFrom(
        [zone({ id: NORTH, name: "North Trap", active: false, customInstructions: "x" })],
        [],
        [],
        NOW,
      ),
    ).toEqual([]);
  });

  it("leaves out an animal that has been sold, even with an assignment still open", () => {
    const zones = guideZonesFrom(
      [zone({ id: NORTH, name: "North Trap", customInstructions: "x" })],
      [assignment({ id: id(20), animalId: DOLLY, zoneId: NORTH })],
      [animal({ id: DOLLY, name: "Dolly", status: "sold" })],
      NOW,
    );

    expect(zones[0]?.occupants).toEqual([]);
  });

  it("hands composeGuide enough to lead each pen with its effective level", () => {
    // The join and the composition meeting is the thing worth asserting: a
    // green pen with the bull in it has to read red.
    const composed = composeGuide(
      { title: "While we are away" },
      guideZonesFrom(
        [zone({ id: NORTH, name: "North Trap", baselineSafetyLevel: 1 })],
        [assignment({ id: id(20), animalId: DOLLY, zoneId: NORTH })],
        [animal({ id: DOLLY, name: "Chief", safetyLevel: 5, safetyNotes: "Bull. Do not enter." })],
        NOW,
      ),
      [],
      NOW,
    );

    expect(composed.pens[0]?.effectiveLevel).toBe(5);
    expect(composed.pens[0]?.doNotHandle).toEqual(["Chief — Bull. Do not enter."]);
  });

  it("carries the area a pen sits in, so the guide reads the same three levels the map does", () => {
    // §5.1's merge is one answer, not one per screen. A guide that held the
    // group's instruction back would be the second answer it exists to end.
    const area = id(30);
    const composed = composeGuide(
      { title: "While we are away" },
      guideZonesFrom(
        [
          zone({
            id: area,
            name: "North",
            type: "area",
            customInstructions: "Road gate stays chained.",
          }),
          zone({
            id: NORTH,
            name: "North Trap",
            parentZoneId: area,
            customInstructions: "Latch sticks. Lift, then pull.",
          }),
        ],
        [assignment({ id: id(20), animalId: DOLLY, zoneId: NORTH })],
        [animal({ id: DOLLY, name: "Dolly", customInstructions: "No grain — she founders." })],
        NOW,
      ),
      [],
      NOW,
    );

    const trap = composed.pens.find((pen) => pen.zoneName === "North Trap");
    expect(trap?.instructions.map((line) => `${line.source}:${line.sourceName}`)).toEqual([
      "zone:North Trap",
      "group:North",
      "animal:Dolly",
    ]);
  });
});

describe("guideChores", () => {
  it("says the rule rather than a day's instances", () => {
    const chores = guideChores(
      [template({ id: id(30), title: "Feed the chickens" })],
      [zone({ id: id(1), name: "Coop" })],
    );

    expect(chores[0]).toMatchObject({ title: "Feed the chickens", when: "Every day" });
  });

  it("names the zone a chore belongs to, so somebody knows where to go", () => {
    const chores = guideChores(
      [template({ id: id(30), title: "Break the ice", zoneId: id(1) })],
      [zone({ id: id(1), name: "North Trap" })],
    );

    expect(chores[0]?.zoneName).toBe("North Trap");
  });

  it("leaves out a one-off, which the app itself never raises", () => {
    // Printing a chore nothing will generate sends somebody out to do
    // something on a day nobody expected it.
    expect(
      guideChores([template({ id: id(30), title: "Fix the gate", recurrence: "once" })], []),
    ).toEqual([]);
  });

  it("leaves out a template that has been switched off", () => {
    expect(
      guideChores([template({ id: id(30), title: "Old routine", active: false })], []),
    ).toEqual([]);
  });

  it("says out loud when a weekly rule fires on no day at all", () => {
    const chores = guideChores(
      [template({ id: id(30), title: "Muck out", recurrence: "weekly", recurrenceDays: [] })],
      [],
    );

    expect(chores[0]?.when).toContain("never fires");
  });
});

describe("the numbers to ring", () => {
  it("takes the emergency-tagged subset, so nothing is retyped", () => {
    const list = guideEmergencyContacts([
      contact({
        id: id(40),
        name: "Dr. Reyes",
        tags: ["vet", "emergency"],
        phones: [{ label: "Cell", number: "555-0142" }],
      }),
      contact({ id: id(41), name: "Feed store", tags: ["feed_vendor"] }),
    ]);

    expect(list.map((held) => held.name)).toEqual(["Dr. Reyes"]);
    expect(list[0]?.phone).toBe("555-0142");
  });

  it("puts the ones with a number first and still lists the ones without", () => {
    // Dropping them would make the omission invisible, which is the one thing
    // an emergency list must not do.
    const list = guideEmergencyContacts([
      contact({ id: id(40), name: "No number", tags: ["emergency"] }),
      contact({
        id: id(41),
        name: "Has one",
        tags: ["emergency"],
        phones: [{ label: "Cell", number: "555-0100" }],
      }),
    ]);

    expect(list.map((held) => held.name)).toEqual(["Has one", "No number"]);
  });

  it("lists the vet separately, tagged or not for emergencies", () => {
    const vets = guideVets([
      contact({ id: id(40), name: "Dr. Reyes", tags: ["vet"] }),
      contact({ id: id(41), name: "Hauler", tags: ["hauler"] }),
    ]);

    expect(vets.map((held) => held.name)).toEqual(["Dr. Reyes"]);
  });
});

/**
 * The livestock feeding plans, as their own section (spec §5.10).
 *
 * Its own section, so the ways it can be quietly wrong are its own too: an
 * amount read as each when it is for them all empties a barn in a quarter of
 * the time, a plan switched off read as live puts feed out nobody meant to,
 * and a plan left off entirely is stock not fed.
 */
describe("guideFeedingPlans", () => {
  const NORTH = id(1);
  const DOLLY = id(10);
  const ROSIE = id(11);
  const RUSTY = id(12);

  const herd = [
    animal({ id: DOLLY, name: "Dolly" }),
    animal({ id: ROSIE, name: "Rosie" }),
    animal({ id: RUSTY, name: "Rusty", species: "dog" }),
  ];
  const zones = [zone({ id: NORTH, name: "North Trap" })];

  it("says who, where and what, in the order the round is walked", () => {
    const composed = guideFeedingPlans(
      [
        plan({ id: id(30), name: "Dolly's extra", animalIds: [DOLLY] }),
        plan({ id: id(31), name: "Winter hay", placeZoneId: NORTH }),
      ],
      feeds,
      herd,
      zones,
      [],
      NOW,
    );

    expect(composed.map((held) => held.name)).toEqual(["Dolly's extra", "Winter hay"]);
    expect(composed[1]?.who).toBe("Dolly and Rosie");
    expect(composed[1]?.where).toBe("North Trap");
    expect(composed[0]?.where).toBeUndefined();
    expect(composed[1]?.lines).toEqual(["12 lb of Range cubes, twice a day, morning"]);
  });

  it("counts a herd rather than listing thirty names", () => {
    const many = Array.from({ length: 6 }, (_, n) => animal({ id: id(60 + n), name: `Cow ${n}` }));
    const composed = guideFeedingPlans(
      [plan({ id: id(30), name: "Hay", animalIds: many.map((cow) => cow.id) })],
      feeds,
      many,
      [],
      [],
      NOW,
    );

    expect(composed[0]?.who).toBe("6 cattle");
  });

  it("leaves out a plan that is switched off", () => {
    // Out of season is not "feed this", and nothing on the page would tell a
    // helper the difference.
    expect(
      guideFeedingPlans(
        [plan({ id: id(30), name: "Creep", active: false })],
        feeds,
        herd,
        [],
        [],
        NOW,
      ),
    ).toEqual([]);
  });

  it("leaves the pets' bowls to the pets' own section", () => {
    // Two sections naming one bowl is how a dog gets fed twice.
    expect(
      guideFeedingPlans(
        [plan({ id: id(30), name: "Rusty's kibble", species: "dog", animalIds: [RUSTY] })],
        feeds,
        herd,
        [],
        [],
        NOW,
      ),
    ).toEqual([]);
  });

  it("leaves out a plan whose animals have all gone", () => {
    const sold = [animal({ id: DOLLY, name: "Dolly", status: "sold" })];
    expect(
      guideFeedingPlans(
        [plan({ id: id(30), name: "Extra", animalIds: [DOLLY] })],
        feeds,
        sold,
        [],
        [],
        NOW,
      ),
    ).toEqual([]);
  });

  it("says whether the amounts are each or for all of them together", () => {
    const each = guideFeedingPlans([plan({ id: id(30), name: "Cubes" })], feeds, herd, [], [], NOW);
    const together = guideFeedingPlans(
      [plan({ id: id(31), name: "Mineral tub", portion: "total" })],
      feeds,
      herd,
      [],
      [],
      NOW,
    );

    expect(each[0]?.portion).toContain("each one gets");
    expect(together[0]?.portion).toContain("together");
  });

  it("says nothing about portions for one animal on her own plan", () => {
    // "Each one gets" over a list of one is noise on a page read in a hurry.
    const composed = guideFeedingPlans(
      [plan({ id: id(30), name: "Dolly's extra", animalIds: [DOLLY] })],
      feeds,
      herd,
      [],
      [],
      NOW,
    );

    expect(composed[0]?.portion).toBeUndefined();
  });

  it("feeds a flock by name and count, and keeps it when the count is not loaded", () => {
    const hens = plan({
      id: id(30),
      name: "Layer pellets",
      species: "chicken",
      animalIds: [],
      flockIds: [id(70)],
    });
    const counted = guideFeedingPlans([hens], feeds, herd, [], [], NOW, [
      { id: id(70), name: "Layers", heads: 14 },
    ]);
    const uncounted = guideFeedingPlans([hens], feeds, herd, [], [], NOW);

    expect(counted[0]?.who).toBe("Layers — 14 birds");
    expect(uncounted[0]?.who).toBe("The chickens");
  });

  it("carries the plan's own notes, which are usually the important half", () => {
    const composed = guideFeedingPlans(
      [plan({ id: id(30), name: "Winter hay", specialNotes: "Ring feeder, not the ground." })],
      feeds,
      herd,
      [],
      [],
      NOW,
    );

    expect(composed[0]?.notes).toBe("Ring feeder, not the ground.");
  });
});

describe("the animal poison line (PETS-R12)", () => {
  it("is listed once there is a pet on the guide, and not before", () => {
    expect(guidePoisonLine([])).toEqual([]);

    const [line] = guidePoisonLine([{}]);
    expect(line).toMatchObject({
      name: "Animal poison control",
      company: "ASPCA",
      phone: "(888) 426-4435",
    });
    // The fee is not printed: the official page gives no amount.
    expect(line?.note).not.toMatch(/\$|fee/i);
  });
});

describe("the sitter's spending limit (PETS-R26)", () => {
  it("is said only when the owner set one", () => {
    expect(guideSpendingLimit(undefined)).toBeUndefined();
    expect(guideSpendingLimit({})).toBeUndefined();
    expect(guideSpendingLimit({ emergencyLimit: { cents: 0 } })).toBeUndefined();
  });

  it("reads in whole dollars when it is one, and to the cent when it is not", () => {
    expect(guideSpendingLimit({ emergencyLimit: { cents: 50000 } })).toBe(
      "In an emergency, go ahead with vet care up to $500 without ringing first.",
    );
    expect(guideSpendingLimit({ emergencyLimit: { cents: 25050 } })).toMatch(/up to \$250\.50 /);
  });
});

describe("the people to ring, as one list", () => {
  it("lists a vet who is also the emergency contact once, where the emergency list put her", () => {
    const both = { id: "a" as never, name: "Dr Okafor", phone: "555-0142" };
    const neighbor = { id: "b" as never, name: "Next door", phone: "555-0100" };
    const other = { id: "c" as never, name: "The clinic", phone: "555-0177" };

    expect(guidePeople([both, neighbor], [both, other]).map((person) => person.name)).toEqual([
      "Dr Okafor",
      "Next door",
      "The clinic",
    ]);
  });
});
