import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { labelerFor, type Animal, type Ulid } from "@galaxy-farm/core";

/**
 * Pets live in the house (Eli, 2026-12-15): a dog, cat or reptile with no
 * place recorded is in the house, not "Not placed", it can be moved anywhere
 * and back home, and it never needs a pasture.
 */

const stored = vi.hoisted(() => ({
  current: {} as Record<string, readonly unknown[]>,
  updates: [] as { id: string; changes: Record<string, unknown> }[],
  creates: [] as unknown[],
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (record: unknown) => {
      stored.creates.push(record);
      return { ok: true, value: record };
    },
    update: async (id: string, changes: Record<string, unknown>) => {
      stored.updates.push({ id, changes });
      return { ok: true, value: {} };
    },
  }),
}));

const { MoveDetails } = await import("../app/(admin)/admin/log/_components/move-details.js");
const { animalEntries, filterEntries, groupEntries, NO_VIEW } =
  await import("../app/(admin)/admin/animals/_components/animal-entries.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const TRAP = "01ARZ3NDEKTSV4RRFFQ69G5Z01" as Ulid;
const BARN = "01ARZ3NDEKTSV4RRFFQ69G5Z02" as Ulid;

const base = {
  propertyId: PROPERTY,
  createdAt: new Date("2025-01-01"),
  updatedAt: new Date("2025-01-01"),
  sex: "male",
  dobIsEstimate: false,
  status: "active",
  ownership: "own",
  safetyLevel: 1,
  photoKeys: [],
};

const DOG = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5D01",
  species: "dog",
  name: "Blue",
} as unknown as Animal;
const CAT = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5D02",
  species: "cat",
  name: "Moth",
} as unknown as Animal;
const COW = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5D03",
  species: "cattle",
  sex: "female",
  tagNumber: "12",
} as unknown as Animal;

const ZONES = [
  { id: TRAP, name: "North Trap", indoor: false, active: true, resting: false },
  { id: BARN, name: "Red Barn", indoor: true, active: true, resting: false },
];

const inTrap = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5M01",
  propertyId: PROPERTY,
  animalId: DOG.id,
  zoneId: TRAP,
  periodFrom: new Date("2026-12-01"),
  slot: "outside",
};

beforeEach(() => {
  stored.current = { animals: [DOG, CAT, COW], zones: ZONES, zoneAssignments: [inTrap] };
  stored.updates = [];
  stored.creates = [];
});

function moveFor(animals: Animal[], onSaved = vi.fn()) {
  render(
    <MoveDetails
      propertyId={PROPERTY}
      actorId={ACTOR}
      kind="move"
      onKind={() => {}}
      animals={animals}
      onSaved={onSaved}
    />,
  );
  return onSaved;
}

describe("moving a pet", () => {
  it("offers the house first, and no Not in a stall", () => {
    moveFor([DOG]);

    const rows = screen.getAllByRole("button", { pressed: false });
    expect(rows[0]).toHaveTextContent("The house");
    expect(screen.queryByText("Not in a stall")).not.toBeInTheDocument();
  });

  it("brings a dog home from the pasture by closing it and opening nothing", async () => {
    const onSaved = moveFor([DOG]);

    await userEvent.click(screen.getByRole("button", { name: /The house/ }));
    await userEvent.click(screen.getByRole("button", { name: "Move 1 animal" }));

    expect(stored.updates.map((entry) => entry.id)).toEqual([inTrap.id]);
    expect(stored.updates[0]?.changes.periodTo).toBeInstanceOf(Date);
    expect(stored.creates).toEqual([]);
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ detail: "Moved: the house." }));
  });

  it("marks the house as where a pet with no place is now", () => {
    moveFor([CAT]);

    expect(screen.getByRole("button", { name: /The house/ })).toHaveTextContent("now here");
  });

  it("puts a dog in the barn in one place: its pasture closes", async () => {
    moveFor([DOG]);

    await userEvent.click(screen.getByRole("button", { name: /Red Barn/ }));
    await userEvent.click(screen.getByRole("button", { name: "Move 1 animal" }));

    expect(stored.updates.map((entry) => entry.id)).toEqual([inTrap.id]);
    expect(stored.creates).toEqual([expect.objectContaining({ zoneId: BARN, slot: "inside" })]);
  });

  it("keeps Not in a stall for cattle", () => {
    moveFor([COW]);

    expect(screen.getByText("Not in a stall")).toBeInTheDocument();
    expect(screen.queryByText("The house")).not.toBeInTheDocument();
  });
});

describe("the animals list", () => {
  const entries = () =>
    animalEntries({
      animals: [DOG, CAT, COW],
      flocks: [],
      adjustments: [],
      zones: ZONES as never,
      assignments: [inTrap] as never,
      health: [],
      breedings: [],
      calvings: [],
      label: labelerFor([]),
      now: new Date("2026-12-15"),
    });

  it("says a pet with no place is in the house", () => {
    const cat = entries().find((entry) => entry.id === CAT.id);
    expect(cat?.line).toContain("in the house");
    const dog = entries().find((entry) => entry.id === DOG.id);
    expect(dog?.line).not.toContain("in the house");
  });

  it("groups it under The house, never Not placed", () => {
    const labels = groupEntries(entries(), "where").map((section) => section.label);
    expect(labels).toContain("The house");
    // Only the cow, which needs a pen, is not placed.
    const notPlaced = groupEntries(entries(), "where").find(
      (section) => section.label === "Not placed",
    );
    expect(notPlaced?.entries.map((entry) => entry.id)).toEqual([COW.id]);
  });

  it("groups by whose, ours first, and leaves Boarding off a customer's row (audit B9)", () => {
    const OWNER = "01ARZ3NDEKTSV4RRFFQ69G5C09" as Ulid;
    const THEIRS = {
      ...COW,
      id: "01ARZ3NDEKTSV4RRFFQ69G5D09",
      tagNumber: "40",
      ownerId: OWNER,
      status: "boarding",
    } as unknown as Animal;
    const all = animalEntries({
      animals: [COW, THEIRS],
      flocks: [],
      adjustments: [],
      zones: ZONES as never,
      assignments: [
        inTrap,
        { ...inTrap, id: "01ARZ3NDEKTSV4RRFFQ69G5M09", animalId: THEIRS.id },
      ] as never,
      health: [],
      breedings: [],
      calvings: [],
      label: labelerFor([]),
      owners: new Map([[OWNER, "Ada Example"]]),
      now: new Date("2026-12-15"),
    });

    expect(all.find((entry) => entry.id === THEIRS.id)?.flag).toBeUndefined();
    const sections = groupEntries(all, "owner");
    expect(sections.map((section) => section.label)).toEqual(["Ours", "Ada Example"]);
    expect(sections[1]?.entries.map((entry) => entry.id)).toEqual([THEIRS.id]);
  });

  it("filters the house to pets at home, and Not placed outside to livestock", () => {
    const house = filterEntries(entries(), { ...NO_VIEW, where: "house" });
    expect(house.map((entry) => entry.id)).toEqual([CAT.id]);
    const none = filterEntries(entries(), { ...NO_VIEW, where: "none" });
    expect(none.map((entry) => entry.id)).toEqual([COW.id]);
  });
});
