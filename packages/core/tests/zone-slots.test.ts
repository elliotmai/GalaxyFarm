import { describe, expect, it } from "vitest";

import {
  animalsWithoutOutside,
  assignmentInSlot,
  canMoveInto,
  conflictingAssignments,
  doubleBookedAnimals,
  effectiveSlot,
  livesInHouse,
  moveToHouse,
  moveToZone,
  moveRefusal,
  openAssignments,
  slotForZone,
  type ZoneAssignment,
} from "../src/entities/zone-assignment.js";
import type { Ulid } from "../src/types/ids.js";

/**
 * An animal stands in at most two places: one outside, one inside (§5.1).
 *
 * Not a limitation — it is what is physically true. Without it the pen board
 * lists the same cow in three pastures and stops being worth walking out with,
 * and "where is she" has no answer.
 */

const id = (n: number): Ulid => `01HQ${String(n).padStart(22, "0")}` as Ulid;

const TRAP = id(1);
const NORTH = id(2);
const BARN = id(3);
const STALL = id(4);
const COW = id(9);

/** The barn and the stall are indoor; the traps are not. */
const INDOOR = new Set([BARN, STALL]);

const at = new Date("2026-08-11T08:00:00Z");
const later = new Date("2026-08-11T17:00:00Z");

function assignment(over: Partial<ZoneAssignment> & { zoneId: Ulid }): ZoneAssignment {
  return {
    id: id(50),
    propertyId: id(0),
    createdAt: at,
    updatedAt: at,
    animalId: COW,
    periodFrom: at,
    slot: "outside",
    ...over,
  } as ZoneAssignment;
}

describe("slotForZone", () => {
  it("reads the slot off the zone rather than asking", () => {
    // §2: derive, don't duplicate. The zone already knows it is indoor, and
    // asking somebody to restate it while moving a cow is asking them to be
    // wrong occasionally.
    expect(slotForZone({ indoor: true })).toBe("inside");
    expect(slotForZone({ indoor: false })).toBe("outside");
  });
});

describe("effectiveSlot", () => {
  it("counts a legacy `primary` row against the slot its zone implies", () => {
    // Every assignment was `primary` before slots were used. Trusting the
    // stored string would let a cow with an old row in a trap be moved into a
    // second trap — two different slot values, one cow, two pastures.
    expect(effectiveSlot({ zoneId: TRAP, slot: "primary" }, INDOOR)).toBe("outside");
    expect(effectiveSlot({ zoneId: BARN, slot: "primary" }, INDOOR)).toBe("inside");
  });

  it("falls back to the stored slot for a zone it does not know", () => {
    // A zone deleted out from under an assignment is a different problem, and
    // guessing "outside" would silently close somebody's barn assignment.
    expect(effectiveSlot({ zoneId: id(99), slot: "inside" }, INDOOR)).toBe("inside");
  });
});

describe("moveToZone", () => {
  it("closes the outside pen she was in when she moves to another one", () => {
    const existing = [assignment({ zoneId: TRAP })];

    const { closed, opened } = moveToZone(
      existing,
      {
        id: id(60),
        propertyId: id(0),
        createdAt: later,
        updatedAt: later,
        animalId: COW,
        zoneId: NORTH,
        indoor: false,
        at: later,
      },
      INDOOR,
    );

    expect(closed).toHaveLength(1);
    expect(closed[0]?.zoneId).toBe(TRAP);
    expect(closed[0]?.periodTo).toEqual(later);
    expect(opened?.zoneId).toBe(NORTH);
    expect(opened?.slot).toBe("outside");
  });

  it("leaves the pasture assignment alone when she goes into the barn", () => {
    // The whole point of two slots: a cow in a stall overnight has not left
    // her trap, and closing it would lose where she goes back to.
    const existing = [assignment({ zoneId: TRAP })];

    const { closed, opened } = moveToZone(
      existing,
      {
        id: id(61),
        propertyId: id(0),
        createdAt: later,
        updatedAt: later,
        animalId: COW,
        zoneId: BARN,
        indoor: true,
        at: later,
      },
      INDOOR,
    );

    expect(closed).toEqual([]);
    expect(opened?.slot).toBe("inside");
  });

  it("closes every open assignment in the slot, not just the first", () => {
    // More than one means the rule was already broken — an older build, or a
    // create that synced while its matching close was rejected. This is where
    // it gets repaired, rather than leaving a cow in two pastures forever.
    const existing = [
      assignment({ id: id(51), zoneId: TRAP }),
      assignment({ id: id(52), zoneId: NORTH, slot: "primary" }),
    ];

    const { closed } = moveToZone(
      existing,
      {
        id: id(62),
        propertyId: id(0),
        createdAt: later,
        updatedAt: later,
        animalId: COW,
        zoneId: id(5),
        indoor: false,
        at: later,
      },
      INDOOR,
    );

    expect(closed.map((entry) => entry.zoneId).sort()).toEqual([TRAP, NORTH].sort());
  });

  it("does not close and reopen the pen she is already in", () => {
    // A zero-length period in the history, written because somebody tapped the
    // zone she was already standing in.
    const existing = [assignment({ zoneId: TRAP })];

    const { closed } = moveToZone(
      existing,
      {
        id: id(63),
        propertyId: id(0),
        createdAt: later,
        updatedAt: later,
        animalId: COW,
        zoneId: TRAP,
        indoor: false,
        at: later,
      },
      INDOOR,
    );

    expect(closed).toEqual([]);
  });

  it("ignores another animal's assignments", () => {
    const existing = [assignment({ zoneId: TRAP, animalId: id(80) })];

    const { closed } = moveToZone(
      existing,
      {
        id: id(64),
        propertyId: id(0),
        createdAt: later,
        updatedAt: later,
        animalId: COW,
        zoneId: NORTH,
        indoor: false,
        at: later,
      },
      INDOOR,
    );

    expect(closed).toEqual([]);
  });

  it("ignores assignments that are already closed", () => {
    // History is not something to close again.
    const existing = [assignment({ zoneId: TRAP, periodTo: at })];

    const { closed } = moveToZone(
      existing,
      {
        id: id(65),
        propertyId: id(0),
        createdAt: later,
        updatedAt: later,
        animalId: COW,
        zoneId: NORTH,
        indoor: false,
        at: later,
      },
      INDOOR,
    );

    expect(closed).toEqual([]);
  });
});

describe("openAssignments", () => {
  it("returns where she is standing now and not where she has been", () => {
    const existing = [
      assignment({ id: id(51), zoneId: TRAP, periodTo: at }),
      assignment({ id: id(52), zoneId: NORTH }),
      assignment({ id: id(53), zoneId: BARN, slot: "inside" }),
    ];

    expect(
      openAssignments(existing, COW)
        .map((entry) => entry.zoneId)
        .sort(),
    ).toEqual([NORTH, BARN].sort());
  });
});

describe("conflictingAssignments", () => {
  it("finds only the open ones in the slot being moved into", () => {
    const existing = [
      assignment({ id: id(51), zoneId: NORTH }),
      assignment({ id: id(52), zoneId: BARN, slot: "inside" }),
    ];

    expect(conflictingAssignments(existing, COW, "outside", INDOOR)).toHaveLength(1);
    expect(conflictingAssignments(existing, COW, "inside", INDOOR)).toHaveLength(1);
  });
});

describe("doubleBookedAnimals", () => {
  it("says nothing when every animal is in one pen per slot", () => {
    const existing = [
      assignment({ id: id(51), zoneId: NORTH }),
      assignment({ id: id(52), zoneId: BARN, slot: "inside" }),
    ];

    expect(doubleBookedAnimals(existing, INDOOR)).toEqual([]);
  });

  it("names an animal standing in two outside pens at once", () => {
    // Invisible on any one screen and obvious across all of them, which is
    // exactly why it needs a query rather than an eye.
    const existing = [
      assignment({ id: id(51), zoneId: NORTH }),
      assignment({ id: id(52), zoneId: TRAP, slot: "primary" }),
    ];

    expect(doubleBookedAnimals(existing, INDOOR)).toEqual([COW]);
  });

  it("does not call one inside and one outside a double booking", () => {
    const existing = [
      assignment({ id: id(51), zoneId: NORTH }),
      assignment({ id: id(52), zoneId: STALL, slot: "inside" }),
    ];

    expect(doubleBookedAnimals(existing, INDOOR)).toEqual([]);
  });
});

/**
 * Moving an animal into the pen she is already in.
 *
 * Reported from the field: a cow was set to her zone, and ended up assigned to
 * that same zone twice — two open rows, same animal, same zone, same slot.
 *
 * `moveToZone` was right that closing and reopening the same zone writes a
 * zero-length period into the history for no reason. It then opened the new
 * one anyway, which is the half of that reasoning that does not follow: if she
 * is already there, the answer is to do *nothing*, not to skip the close and
 * keep the open.
 *
 * It is reachable from every screen that moves an animal — picking her current
 * pen from a list of pens is the obvious thing to do — and it leaves a record
 * that no screen can show correctly afterwards.
 */
describe("moving an animal into the zone she is already in", () => {
  const already = [assignment({ id: id(70), zoneId: TRAP })];

  const moveHere = () =>
    moveToZone(
      already,
      {
        id: id(71),
        propertyId: id(0),
        createdAt: later,
        updatedAt: later,
        animalId: COW,
        zoneId: TRAP,
        indoor: false,
        at: later,
      },
      INDOOR,
    );

  it("opens nothing, rather than a second row beside the first", () => {
    const { opened, closed } = moveHere();

    expect(opened).toBeUndefined();
    expect(closed).toEqual([]);
  });

  it("says she was already there, so a screen can tell somebody", () => {
    // Silence would read as a move that happened. It did not, and the
    // difference matters to whoever pressed the button.
    expect(moveHere().alreadyThere).toBe(true);
  });

  it("still moves her when the zone is genuinely different", () => {
    const { opened, alreadyThere } = moveToZone(
      already,
      {
        id: id(72),
        propertyId: id(0),
        createdAt: later,
        updatedAt: later,
        animalId: COW,
        zoneId: NORTH,
        indoor: false,
        at: later,
      },
      INDOOR,
    );

    expect(alreadyThere).toBe(false);
    expect(opened?.zoneId).toBe(NORTH);
  });

  it("repairs the slot while leaving her where she is", () => {
    // She is in the trap twice over — once on a legacy `primary` row. Setting
    // her to that same trap should tidy the duplicate rather than add a third.
    const twice = [
      assignment({ id: id(73), zoneId: TRAP }),
      assignment({ id: id(74), zoneId: TRAP, slot: "primary" }),
    ];

    const { closed, opened, alreadyThere } = moveToZone(
      twice,
      {
        id: id(75),
        propertyId: id(0),
        createdAt: later,
        updatedAt: later,
        animalId: COW,
        zoneId: TRAP,
        indoor: false,
        at: later,
      },
      INDOOR,
    );

    expect(alreadyThere).toBe(true);
    expect(opened).toBeUndefined();
    // The oldest stays open — it holds the true date she arrived. The rest are
    // closed, because two open rows for one place is the fault being repaired.
    expect(closed).toHaveLength(1);
    expect(closed[0]?.id).toBe(id(74));
  });
});

describe("finding a cow booked into one place twice", () => {
  it("catches two open rows for the same zone, not only for different ones", () => {
    // The detector counted *distinct zones* per slot, so the duplicate the
    // field reported — same animal, same zone, same slot, twice — gave a set
    // of size one and passed. The check written for this class of fault was
    // blind to the shape it actually took.
    const duplicated = [
      assignment({ id: id(80), zoneId: TRAP }),
      assignment({ id: id(81), zoneId: TRAP }),
    ];

    expect(doubleBookedAnimals(duplicated, INDOOR)).toEqual([COW]);
  });

  it("still catches the two-pastures case it was written for", () => {
    const twoPastures = [
      assignment({ id: id(82), zoneId: TRAP }),
      assignment({ id: id(83), zoneId: NORTH }),
    ];

    expect(doubleBookedAnimals(twoPastures, INDOOR)).toEqual([COW]);
  });

  it("says nothing about a cow with one pen and one stall", () => {
    const proper = [
      assignment({ id: id(84), zoneId: TRAP }),
      assignment({ id: id(85), zoneId: STALL, slot: "inside" }),
    ];

    expect(doubleBookedAnimals(proper, INDOOR)).toEqual([]);
  });
});

/**
 * Everything on the place stands somewhere outdoors (§5.1).
 *
 * A pen, a pasture, or — when it is away — the off-site zone, which is not
 * indoor and so counts. A barn or a stall is the *second* place an animal can
 * be, never the only one: a cow whose only assignment is a stall reads as
 * living in the barn, and the pen board cannot say where she goes back to.
 */
describe("animals with nowhere outside to be", () => {
  const onFarm = { id: COW, status: "active" };

  it("names a cow with no assignment at all", () => {
    expect(animalsWithoutOutside([onFarm], [], INDOOR)).toEqual([COW]);
  });

  it("is satisfied by a pen", () => {
    expect(animalsWithoutOutside([onFarm], [assignment({ zoneId: TRAP })], INDOOR)).toEqual([]);
  });

  it("is not satisfied by a stall alone", () => {
    // The failing shape, and the reason this exists. She is in the barn
    // tonight; the record cannot say where she came from or goes back to.
    const stalledOnly = [assignment({ zoneId: STALL, slot: "inside" })];

    expect(animalsWithoutOutside([onFarm], stalledOnly, INDOOR)).toEqual([COW]);
  });

  it("is satisfied by a pen even while she is in a stall", () => {
    const both = [
      assignment({ id: id(90), zoneId: TRAP }),
      assignment({ id: id(91), zoneId: STALL, slot: "inside" }),
    ];

    expect(animalsWithoutOutside([onFarm], both, INDOOR)).toEqual([]);
  });

  it("counts a legacy primary row on an outdoor zone", () => {
    // Rows written before the slots existed say `primary`. The zone still
    // says where she is, and demanding she be re-entered would be busywork.
    const legacy = [assignment({ zoneId: TRAP, slot: "primary" })];

    expect(animalsWithoutOutside([onFarm], legacy, INDOOR)).toEqual([]);
  });

  it("ignores an assignment she has already left", () => {
    const past = [assignment({ zoneId: TRAP, periodTo: later })];

    expect(animalsWithoutOutside([onFarm], past, INDOOR)).toEqual([COW]);
  });

  it("asks nothing of an animal that is not on the place", () => {
    // A sold cow needs no pen, and demanding one would fill the list with
    // animals nobody can act on — which is how a list of problems stops
    // being read.
    expect(animalsWithoutOutside([{ id: COW, status: "sold" }], [], INDOOR)).toEqual([]);
    expect(animalsWithoutOutside([{ id: COW, status: "deceased" }], [], INDOOR)).toEqual([]);
  });

  it("still asks it of a boarded animal, which is here and eating", () => {
    expect(animalsWithoutOutside([{ id: COW, status: "boarding" }], [], INDOOR)).toEqual([COW]);
  });
});

describe("where an animal is standing in one slot", () => {
  it("finds the pen and the stall separately", () => {
    const both = [
      assignment({ id: id(92), zoneId: TRAP }),
      assignment({ id: id(93), zoneId: STALL, slot: "inside" }),
    ];

    expect(assignmentInSlot(both, COW, "outside", INDOOR)?.zoneId).toBe(TRAP);
    expect(assignmentInSlot(both, COW, "inside", INDOOR)?.zoneId).toBe(STALL);
  });

  it("says nothing for a slot she is not in, which is the ordinary case inside", () => {
    const outsideOnly = [assignment({ zoneId: TRAP })];

    expect(assignmentInSlot(outsideOnly, COW, "inside", INDOOR)).toBeUndefined();
  });
});

describe("pets live in the house (Eli, 2026-12-15)", () => {
  const DOG = COW;
  const move = (zoneId: Ulid, indoor: boolean, onePlace: boolean) => ({
    id: id(60),
    propertyId: id(0),
    createdAt: later,
    updatedAt: later,
    animalId: DOG,
    zoneId,
    indoor,
    at: later,
    onePlace,
  });

  it("is said of dogs, cats and reptiles, never of livestock", () => {
    expect(livesInHouse({ species: "dog" })).toBe(true);
    expect(livesInHouse({ species: "cat" })).toBe(true);
    expect(livesInHouse({ species: "reptile" })).toBe(true);
    expect(livesInHouse({ species: "cattle" })).toBe(false);
    expect(livesInHouse({ species: "horse" })).toBe(false);
    expect(livesInHouse({ species: "chicken" })).toBe(false);
  });

  it("puts a pet in one place at a time: into the barn closes the pasture", () => {
    const existing = [assignment({ id: id(70), animalId: DOG, zoneId: TRAP })];

    const { closed, opened } = moveToZone(existing, move(BARN, true, true), INDOOR);

    expect(closed.map((a) => a.id)).toEqual([id(70)]);
    expect(opened).toMatchObject({ zoneId: BARN, slot: "inside" });
  });

  it("still leaves a cow's pasture open when she goes into the barn", () => {
    const existing = [assignment({ id: id(70), zoneId: TRAP })];

    const { closed, opened } = moveToZone(existing, move(BARN, true, false), INDOOR);

    expect(closed).toEqual([]);
    expect(opened).toMatchObject({ zoneId: BARN, slot: "inside" });
  });

  it("calls a pet already in that place already there, and closes the other one", () => {
    const existing = [
      assignment({ id: id(70), animalId: DOG, zoneId: TRAP }),
      assignment({ id: id(71), animalId: DOG, zoneId: BARN, slot: "inside" }),
    ];

    const { closed, opened, alreadyThere } = moveToZone(existing, move(BARN, true, true), INDOOR);

    expect(alreadyThere).toBe(true);
    expect(opened).toBeUndefined();
    expect(closed.map((a) => a.id)).toEqual([id(70)]);
  });

  it("brings a pet home by closing every place it is in and opening none", () => {
    const existing = [
      assignment({ id: id(70), animalId: DOG, zoneId: TRAP }),
      assignment({ id: id(71), animalId: DOG, zoneId: BARN, slot: "inside" }),
      assignment({ id: id(72), animalId: DOG, zoneId: NORTH, periodTo: at }),
    ];

    const { closed, opened, alreadyThere } = moveToHouse(existing, DOG, later);

    expect(closed.map((a) => a.id).sort()).toEqual([id(70), id(71)]);
    expect(closed.every((a) => a.periodTo === later)).toBe(true);
    expect(opened).toBeUndefined();
    expect(alreadyThere).toBe(false);
  });

  it("says a pet with no place is already home", () => {
    expect(moveToHouse([], DOG, later)).toEqual({ closed: [], alreadyThere: true });
  });
});

describe("where an animal may be moved (Eli, 2026-12-16)", () => {
  const cow = { species: "cattle" as const };
  const dog = { species: "dog" as const };
  const hen = { species: "chicken" as const };

  it("never into an area, a garden or the working facility", () => {
    for (const type of ["area", "garden_area", "working_facility"] as const) {
      expect(canMoveInto(cow, { type })).toBe(false);
      expect(canMoveInto(dog, { type })).toBe(false);
      expect(canMoveInto(hen, { type })).toBe(false);
    }
  });

  it("into a coop only for poultry, and says why", () => {
    expect(canMoveInto(hen, { type: "coop" })).toBe(true);
    expect(canMoveInto({ species: "quail" }, { type: "coop" })).toBe(true);
    expect(canMoveInto(cow, { type: "coop" })).toBe(false);
    expect(moveRefusal(dog, { type: "coop" })).toBe("Only poultry go in a coop.");
  });

  it("anywhere an animal lives: pens, pastures, barns, stalls and off site", () => {
    for (const type of ["pen", "pasture", "barn", "stall", "off_site"] as const) {
      expect(canMoveInto(cow, { type })).toBe(true);
      expect(canMoveInto(dog, { type })).toBe(true);
    }
  });
});
