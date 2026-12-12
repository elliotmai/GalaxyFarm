import { describe, expect, it } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";

import {
  isPet,
  outstandingPetCare,
  penAssignments,
  petBriefing,
  petBriefings,
  petsOnFarm,
  PET_SPECIES,
  rabiesStatus,
  type PetCareRecord,
} from "../src/index.js";

/**
 * §5.8, and the one sentence in it that matters most: "Pets appear in the
 * housesitter guide automatically."
 *
 * The tests below are about the two ways that can go wrong — care that is
 * outstanding but not shown, and a dog that bites listed under one that does
 * not.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const on = (day: number) => new Date(Date.UTC(2026, 5, day, 12));
const NOW = on(15);

const animal = (overrides: Partial<Animal> & Pick<Animal, "id">): Animal =>
  ({
    propertyId: id(0),
    createdAt: on(1),
    updatedAt: on(1),
    species: "dog",
    sex: "female",
    dobIsEstimate: false,
    status: "active",
    ownership: "own",
    safetyLevel: 1,
    photoKeys: [],
    ...overrides,
  }) as Animal;

describe("what counts as a pet", () => {
  it("is a dog, a cat or a reptile, and nothing else", () => {
    expect(PET_SPECIES).toEqual(["dog", "cat", "reptile"]);
    expect(isPet({ species: "cat" })).toBe(true);
    expect(isPet({ species: "reptile" })).toBe(true);
    expect(isPet({ species: "cattle" })).toBe(false);
  });

  it("keeps a pet out of the placements a pen is worked out from", () => {
    // Reported: a dog was dragged into a pen on the property map, which the
    // map was perfectly willing to write. The row exists; what has to stop is
    // it counting — as an occupant, as a head against capacity, and as a
    // handling level the pen inherits from whoever is standing in it.
    const rusty = animal({ id: id(1), name: "Rusty" });
    const cow = animal({ id: id(2), name: "Andromeda", species: "cattle" });

    const kept = penAssignments(
      [
        { animalId: rusty.id, zoneId: id(9) },
        { animalId: cow.id, zoneId: id(9) },
      ],
      [rusty, cow],
    );

    expect(kept).toEqual([{ animalId: cow.id, zoneId: id(9) }]);
  });

  it("leaves a placement alone when it cannot see the animal behind it", () => {
    // A device part-way through a sync holds assignments whose animals have
    // not landed yet. Dropping those would empty every pen on the board for as
    // long as the gap lasts, which is a worse lie than the one being fixed.
    const stranger = { animalId: id(7), zoneId: id(9) };

    expect(penAssignments([stranger], [])).toEqual([stranger]);
  });

  it("lists the ones still living here, by name", () => {
    const pets = petsOnFarm([
      animal({ id: id(1), name: "Rusty" }),
      animal({ id: id(2), name: "Biscuit", species: "cat" }),
      // Gone, and a housesitter must not be sent looking for her.
      animal({ id: id(3), name: "Poppy", status: "deceased", diedOn: on(2) }),
      animal({ id: id(4), name: "Andromeda", species: "cattle" }),
    ]);

    expect(pets.map((pet) => pet.name)).toEqual(["Biscuit", "Rusty"]);
  });
});

describe("outstandingPetCare", () => {
  const rabies = (overrides: Partial<PetCareRecord>): PetCareRecord => ({
    id: id(10),
    animalId: id(1),
    label: "Rabies",
    performedOn: on(1),
    nextDueOn: on(20),
    ...overrides,
  });

  it("reports a booster inside the lead time, and how long is left", () => {
    const needs = outstandingPetCare([rabies({})], NOW);

    expect(needs).toHaveLength(1);
    expect(needs[0]).toMatchObject({ label: "Rabies", status: "upcoming", daysUntil: 5 });
  });

  it("says nothing about one that is still months away", () => {
    expect(outstandingPetCare([rabies({ nextDueOn: on(90) })], NOW)).toEqual([]);
  });

  it("calls a passed date overdue rather than upcoming", () => {
    const needs = outstandingPetCare([rabies({ nextDueOn: on(3) })], NOW);

    expect(needs[0]?.status).toBe("overdue");
    expect(needs[0]?.daysUntil).toBeLessThan(0);
  });

  it("treats a later record of the same thing as having covered it", () => {
    // Giving the booster is itself a record. Asking somebody to also tick the
    // first one off guarantees the two disagree.
    const needs = outstandingPetCare(
      [
        rabies({ id: id(10), nextDueOn: on(10) }),
        rabies({ id: id(11), performedOn: on(11), nextDueOn: on(300) }),
      ],
      NOW,
    );

    expect(needs).toEqual([]);
  });

  it("does not let another pet's shot cover this one", () => {
    const needs = outstandingPetCare(
      [
        rabies({ id: id(10), nextDueOn: on(10) }),
        rabies({ id: id(11), animalId: id(2), performedOn: on(11), nextDueOn: on(300) }),
      ],
      NOW,
    );

    expect(needs.map((need) => need.animalId)).toEqual([id(1)]);
  });

  it("ignores a record with no next date — most treatments have none", () => {
    expect(outstandingPetCare([rabies({ nextDueOn: undefined })], NOW)).toEqual([]);
  });

  it("orders the soonest first, so the list reads as a queue", () => {
    const needs = outstandingPetCare(
      [
        rabies({ id: id(10), label: "Rabies", nextDueOn: on(20) }),
        rabies({ id: id(11), label: "Heartworm", nextDueOn: on(2) }),
        rabies({ id: id(12), label: "Flea", nextDueOn: on(16) }),
      ],
      NOW,
    );

    expect(needs.map((need) => need.label)).toEqual(["Heartworm", "Flea", "Rabies"]);
  });
});

describe("petBriefing", () => {
  it("leads with the handling level in words, not a number", () => {
    const briefing = petBriefing({
      pet: animal({
        id: id(1),
        name: "Rusty",
        safetyLevel: 4,
        safetyNotes: "Guards the porch. Let him out before you come in.",
        customInstructions: "Back door, not the gate.",
      }),
      feeding: [{ text: "1 scoop of Purina, twice daily" }],
      medicines: ["Apoquel, one tablet with breakfast"],
      vetName: "Dr. Reyes",
      vetPhone: "555-0142",
    });

    expect(briefing.safetyLabel).not.toBe("4");
    expect(briefing.safetyLabel.length).toBeGreaterThan(1);
    expect(briefing.handleWithCare).toBe(true);
    expect(briefing.vet).toBe("Dr. Reyes — 555-0142");
    expect(briefing.feeding).toEqual(["1 scoop of Purina, twice daily"]);
    expect(briefing.medicines).toEqual(["Apoquel, one tablet with breakfast"]);
  });

  it("names the vet without a number rather than dropping them", () => {
    const briefing = petBriefing({
      pet: animal({ id: id(1), name: "Rusty" }),
      feeding: [],
      medicines: [],
      vetName: "Dr. Reyes",
    });

    expect(briefing.vet).toBe("Dr. Reyes");
  });

  it("honors the farm's own words for a level", () => {
    const briefing = petBriefing(
      { pet: animal({ id: id(1), name: "Rusty", safetyLevel: 3 }), feeding: [], medicines: [] },
      { 3: "Ask first" },
    );

    expect(briefing.safetyLabel).toBe("Ask first");
  });

  it("puts the animal a helper must be careful with at the top", () => {
    const briefings = petBriefings([
      { pet: animal({ id: id(1), name: "Biscuit", safetyLevel: 1 }), feeding: [], medicines: [] },
      { pet: animal({ id: id(2), name: "Rusty", safetyLevel: 5 }), feeding: [], medicines: [] },
      { pet: animal({ id: id(3), name: "Alfie", safetyLevel: 1 }), feeding: [], medicines: [] },
    ]);

    expect(briefings.map((briefing) => briefing.name)).toEqual(["Rusty", "Alfie", "Biscuit"]);
  });
});

describe("where a dog or a cat stands on rabies (PETS-R25)", () => {
  const REX = id(60);
  const shot = (overrides: Partial<PetCareRecord>): PetCareRecord => ({
    id: id(61),
    animalId: REX,
    label: "Rabies",
    performedOn: on(1),
    ...overrides,
  });
  const grown = animal({ id: REX, dob: new Date(2021, 3, 1) });

  it("gives the last shot on file, whatever it was written down as", () => {
    const status = rabiesStatus(
      grown,
      [shot({}), shot({ id: id(62), label: "Imrab 3", performedOn: on(10) })],
      NOW,
    );

    expect(status).toEqual({ kind: "shot", on: on(10) });
  });

  it("does not count another vaccine, another pet's shot, or one dated ahead", () => {
    const status = rabiesStatus(
      grown,
      [
        shot({ label: "DHPP" }),
        shot({ id: id(63), animalId: id(64) }),
        shot({ id: id(65), performedOn: on(20) }),
      ],
      NOW,
    );

    expect(status).toEqual({ kind: "none" });
  });

  it("counts a shot dated today, though the form saved it at noon and it is nine", () => {
    const today = shot({ performedOn: new Date(2026, 5, 15, 12) });

    expect(rabiesStatus(grown, [today], new Date(2026, 5, 15, 9))).toEqual({
      kind: "shot",
      on: today.performedOn,
    });
    // Tomorrow's is still ahead.
    expect(rabiesStatus(grown, [today], new Date(2026, 5, 14, 23))).toEqual({ kind: "none" });
  });

  it("reads the day off the record, not off the clock of the machine doing the reading", () => {
    // Noon on December 13 in Texas, as the form saved it.
    const saved = shot({ performedOn: new Date("2026-12-13T18:00:00Z") });

    // Eight in the evening on the 12th in Texas is already the 13th on a
    // server keeping UTC: the shot is tomorrow's and has not been given.
    expect(rabiesStatus(grown, [saved], new Date("2026-12-13T02:00:00Z"))).toEqual({
      kind: "none",
    });
    // Nine the next morning, it has.
    expect(rabiesStatus(grown, [saved], new Date("2026-12-13T15:00:00Z"))).toMatchObject({
      kind: "shot",
    });
  });

  it("gives one under four months the day the first shot is due by", () => {
    const pup = animal({ id: REX, dob: new Date(2026, 4, 1) });

    expect(rabiesStatus(pup, [], NOW)).toEqual({
      kind: "due",
      by: new Date(2026, 8, 1),
      estimate: false,
    });
    expect(rabiesStatus({ ...pup, dobIsEstimate: true }, [], NOW)).toMatchObject({
      kind: "due",
      estimate: true,
    });
  });

  it("lands on the last day of a shorter month for one born on the 31st", () => {
    const pup = animal({ id: REX, dob: new Date(2025, 9, 31) });

    expect(rabiesStatus(pup, [], new Date(2025, 11, 1))).toMatchObject({
      kind: "due",
      by: new Date(2026, 1, 28),
    });
  });

  it("says none on file past four months, or with no birth date, and stops there", () => {
    expect(rabiesStatus(animal({ id: REX, dob: new Date(2026, 0, 1) }), [], NOW)).toEqual({
      kind: "none",
    });
    expect(rabiesStatus(animal({ id: REX }), [], NOW)).toEqual({ kind: "none" });
  });

  it("says nothing for a reptile", () => {
    expect(rabiesStatus(animal({ id: REX, species: "reptile" }), [shot({})], NOW)).toBeUndefined();
  });

  it("carries the line into the briefing a sitter reads", () => {
    const briefing = petBriefing({
      pet: animal({ id: REX, name: "Rex" }),
      feeding: [],
      medicines: [],
      rabies: "Last shot Jun 1, 2026.",
    });

    expect(briefing.rabies).toBe("Last shot Jun 1, 2026.");
  });
});
