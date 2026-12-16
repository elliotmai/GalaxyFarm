import { describe, expect, it } from "vitest";

import { customerProfile } from "../lib/customer-profile.js";

const NOW = new Date("2026-12-05T12:00:00Z");
const base = { propertyId: "p", createdAt: NOW, updatedAt: NOW };

const cow = (id: string, extra = {}) =>
  ({
    ...base,
    id,
    ownerId: "c1",
    ownership: "client",
    species: "cattle",
    tagNumber: id,
    ...extra,
  }) as never;
const drop = (id: string, extra = {}) =>
  ({
    ...base,
    id,
    groupId: "g1",
    ownerId: "c1",
    droppedOffOn: new Date("2026-11-28"),
    animalIds: ["a1", "a2"],
    ...extra,
  }) as never;

const empty = {
  animals: [],
  dropOffs: [],
  groups: [],
  invoices: [],
  semen: [],
  breedings: [],
  health: [],
};

describe("customerProfile", () => {
  it("puts cows on the farm only while their drop-off is open", () => {
    const records = {
      ...empty,
      animals: [cow("a1"), cow("a2"), cow("a3")],
      groups: [{ ...base, id: "g1", name: "December" }] as never,
      dropOffs: [drop("d1", { pickUpOn: new Date("2026-12-14") })],
    };
    const profile = customerProfile({ id: "c1" } as never, records, NOW);
    expect(profile.herd.filter((m) => m.where.kind === "here")).toHaveLength(2);
    expect(profile.herd.find((m) => m.animal.id === "a3")?.where.kind).toBe("home");
    expect(profile.headHere).toBe(2);
    expect(profile.nextPickUp).toEqual(new Date("2026-12-14"));
  });

  it("counts a calf at side as here exactly when its dam is", () => {
    const records = {
      ...empty,
      animals: [cow("a1"), cow("a2"), cow("a3"), cow("k1"), cow("k2")],
      groups: [{ ...base, id: "g1", name: "December" }] as never,
      dropOffs: [
        drop("d1", { pickUpOn: new Date("2026-12-14"), cows: [{ animalId: "a1", calfId: "k1" }] }),
      ],
      // A calf born to a cow who is at home: it is not here.
      calvings: [{ ...base, id: "cv1", damId: "a3", calfAnimalId: "k2", date: NOW }] as never,
    };
    const profile = customerProfile({ id: "c1" } as never, records, NOW);
    expect(profile.calvesHere).toBe(1);
    expect(profile.headHere).toBe(3);
    expect(profile.herd.some((member) => member.animal.id === "k1")).toBe(false);
    expect(profile.herd.some((member) => member.animal.id === "k2")).toBe(false);
  });

  it("sends cows home once picked up and remembers when they were last here", () => {
    const records = {
      ...empty,
      animals: [cow("a1")],
      dropOffs: [drop("d1", { pickedUpOn: new Date("2026-12-01") })],
    };
    const [member] = customerProfile({ id: "c1" } as never, records, NOW).herd;
    expect(member?.where).toEqual({ kind: "home", lastHere: new Date("2026-11-28") });
  });

  it("says when a cow went home on pick-up, calf at side included, not the drop-off day", () => {
    const records = {
      ...empty,
      animals: [cow("a1", { status: "departed" }), cow("calf1", { status: "departed" })],
      dropOffs: [
        drop("d1", {
          animalIds: ["a1"],
          cows: [{ animalId: "a1", calfId: "calf1" }],
          pickedUpOn: new Date("2026-12-05"),
        }),
      ],
    };
    const profile = customerProfile({ id: "c1" } as never, records, NOW);
    const cowMember = profile.herd.find((m) => m.animal.id === "a1");
    const calfMember = profile.herd.find((m) => m.animal.id === "calf1");
    expect(cowMember?.where).toEqual({
      kind: "gone",
      lastHere: new Date("2026-11-28"),
      wentHome: new Date("2026-12-05"),
    });
    // A calf at side is shown with her dam, not as a head of her own.
    expect(calfMember).toBeUndefined();
  });

  it("keeps a cow in the herd when a plan names her as another cow's calf", () => {
    const records = {
      ...empty,
      animals: [cow("a1", { status: "departed" }), cow("a2", { status: "departed" })],
      dropOffs: [
        drop("d1", {
          animalIds: ["a1", "a2"],
          cows: [{ animalId: "a1", calfId: "a2" }, { animalId: "a2" }],
          pickedUpOn: new Date("2026-12-05"),
        }),
      ],
    };
    const profile = customerProfile({ id: "c1" } as never, records, NOW);
    expect(profile.herd.find((m) => m.animal.id === "a2")).toBeDefined();
  });

  it("does not count an empty straw line in the semen", () => {
    const records = {
      ...empty,
      semen: [
        { ...base, id: "s1", ownerContactId: "c1", sireName: "Sam", strawsOnHand: 0 },
        { ...base, id: "s2", ownerContactId: "c1", sireName: "Rex", strawsOnHand: 3 },
      ] as never,
    };
    const profile = customerProfile({ id: "c1" } as never, records, NOW);
    expect(profile.semen.map((line) => line.sireName)).toEqual(["Rex"]);
    expect(profile.straws).toBe(3);
  });

  it("copes with a customer who has no records at all", () => {
    const profile = customerProfile({ id: "nobody" } as never, empty, NOW);
    expect(profile.herd).toEqual([]);
    expect(profile.headHere).toBe(0);
    expect(profile.timeline).toEqual([]);
  });
});

import { byLastName, lastNameKey } from "../lib/customer-profile.js";

describe("ordering by last name", () => {
  it("files people the QuickBooks way, then by their own last name", () => {
    expect(lastNameKey({ name: "Mike Waller" }, "Waller, Mike")).toBe("Waller");
    expect(lastNameKey({ name: "Dana Haney", lastName: "Haney" })).toBe("Haney");
    expect(lastNameKey({ name: "Cal Morrison" })).toBe("Morrison");
  });

  it("sorts A to Z with ties broken by first name", () => {
    const rows = [
      { key: "Waller", name: "Mike Waller" },
      { key: "haney", name: "Dana Haney" },
      { key: "Waller", name: "Jean Waller" },
    ].sort(byLastName);
    expect(rows.map((row) => row.name)).toEqual(["Dana Haney", "Jean Waller", "Mike Waller"]);
  });
});

describe("breedings", () => {
  it("shows an imported breeding once, not as a record and again as an invoice event", () => {
    const day = new Date("2026-06-06T00:00:00Z");
    const records = {
      ...empty,
      animals: [cow("a1")],
      breedings: [
        {
          ...base,
          id: "b1",
          damId: "a1",
          method: "AI",
          sireName: "Here I Am",
          date: day,
          notes: "From QuickBooks invoice 97",
        },
      ] as never,
      history: [
        {
          ...base,
          id: "h1",
          ownerId: "c1",
          animalId: "a1",
          kind: "ai",
          eventDate: day,
          invoiceDate: day,
          details: { sire: "Here I Am" },
          qbDocNumber: "97",
          uncertain: false,
        },
        {
          ...base,
          id: "h2",
          ownerId: "c1",
          animalId: "a1",
          kind: "ai",
          eventDate: new Date("2025-06-01T00:00:00Z"),
          invoiceDate: day,
          details: { sire: "Predator" },
          qbDocNumber: "41",
          uncertain: false,
        },
      ] as never,
    };
    const profile = customerProfile({ id: "c1" } as never, records, NOW);
    const [member] = profile.herd;
    expect(member?.breedings.map((row) => [row.bull, row.source])).toEqual([
      ["Here I Am", "Invoice 97"],
      ["Predator", "Invoice 41"],
    ]);
    expect(profile.timeline.filter((entry) => entry.kind === "breeding")).toHaveLength(2);
  });

  it("treats an invoice dated a day off a logged breeding as the same breeding", () => {
    const records = {
      ...empty,
      animals: [cow("a1")],
      breedings: [
        { ...base, id: "b1", damId: "a1", method: "AI", date: new Date("2026-02-15T00:00:00Z") },
      ] as never,
      history: [
        {
          ...base,
          id: "h1",
          ownerId: "c1",
          animalId: "a1",
          kind: "ai",
          eventDate: new Date("2026-02-14T00:00:00Z"),
          invoiceDate: new Date("2026-02-14T00:00:00Z"),
          details: { sire: "Tahoe" },
          qbDocNumber: "82",
          uncertain: false,
        },
      ] as never,
    };
    const profile = customerProfile({ id: "c1" } as never, records, NOW);
    expect(profile.herd[0]?.breedings).toHaveLength(1);
    expect(profile.timeline.filter((entry) => entry.kind === "breeding")).toHaveLength(1);
  });
});
