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

  it("sends cows home once picked up and remembers when they were last here", () => {
    const records = {
      ...empty,
      animals: [cow("a1")],
      dropOffs: [drop("d1", { pickedUpOn: new Date("2026-12-01") })],
    };
    const [member] = customerProfile({ id: "c1" } as never, records, NOW).herd;
    expect(member?.where).toEqual({ kind: "home", lastHere: new Date("2026-11-28") });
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
