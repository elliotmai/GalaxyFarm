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
    const profile = customerProfile({ id: "c1" }, records, NOW);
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
    const [member] = customerProfile({ id: "c1" }, records, NOW).herd;
    expect(member?.where).toEqual({ kind: "home", lastHere: new Date("2026-11-28") });
  });

  it("copes with a customer who has no records at all", () => {
    const profile = customerProfile({ id: "nobody" }, empty, NOW);
    expect(profile.herd).toEqual([]);
    expect(profile.headHere).toBe(0);
    expect(profile.timeline).toEqual([]);
  });
});
