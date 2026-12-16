import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

/**
 * The bull the owner names at check-in (Eli, 2026-12-15). Naming him saves the
 * plan on the owner's open drop-off and leaves the tank alone; marking her bred
 * then draws that straw. Every name here is made up.
 */

type Store = { records: unknown[]; loading: boolean };
type Write = { store: string; id: string; patch: Record<string, unknown> };

const stored = vi.hoisted(() => ({ current: {} as Record<string, Store> }));
const writes = vi.hoisted(() => [] as Write[]);

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => stored.current[store] ?? { records: [], loading: false },
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: (store: string) => ({
    create: async (input: object) => ({ ok: true, value: { id: BREEDING, ...input } }),
    update: async (id: string, patch: Record<string, unknown>) => {
      writes.push({ store, id, patch });
      return { ok: true, value: patch };
    },
    remove: async () => ({ ok: true, value: {} }),
  }),
}));

const { useGroup } = await import("../app/(admin)/admin/cattle/group/_components/use-group.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const GROUP = "01ARZ3NDEKTSV4RRFFQ69G5FG1" as Ulid;
const DROP = "01ARZ3NDEKTSV4RRFFQ69G5FD1" as Ulid;
const OWNER = "01ARZ3NDEKTSV4RRFFQ69G5FO1" as Ulid;
const COW = "01ARZ3NDEKTSV4RRFFQ69G5FA1" as Ulid;
const CALF = "01ARZ3NDEKTSV4RRFFQ69G5FA2" as Ulid;
const BREEDING = "01ARZ3NDEKTSV4RRFFQ69G5FB1" as Ulid;
const HERS = "01ARZ3NDEKTSV4RRFFQ69G5FS1" as Ulid;
const OURS = "01ARZ3NDEKTSV4RRFFQ69G5FS2" as Ulid;

const base = {
  propertyId: PROPERTY,
  createdAt: new Date(2027, 1, 1),
  updatedAt: new Date(2027, 1, 1),
};

function setUp(cows: object[] = []) {
  stored.current = {
    breedingGroups: {
      records: [
        {
          ...base,
          id: GROUP,
          name: "Spring round",
          startsOn: new Date(2027, 2, 1),
          animalIds: [],
        },
      ],
      loading: false,
    },
    groupDropOffs: {
      records: [
        {
          ...base,
          id: DROP,
          groupId: GROUP,
          ownerId: OWNER,
          droppedOffOn: new Date(2027, 2, 1),
          animalIds: [COW],
          cows,
        },
      ],
      loading: false,
    },
    animals: {
      records: [{ ...base, id: COW, ownerId: OWNER, status: "boarding", species: "cattle" }],
      loading: false,
    },
    semenInventory: {
      records: [
        {
          ...base,
          id: HERS,
          sireName: "Night Train",
          strawsOnHand: 4,
          ownerContactId: OWNER,
        },
        { ...base, id: OURS, sireName: "Dusty Road", strawsOnHand: 2 },
      ],
      loading: false,
    },
  };
  return renderHook(() => useGroup(PROPERTY, ACTOR, GROUP)).result.current;
}

const dropWrites = () => writes.filter((write) => write.store === "groupDropOffs");
const tankWrites = () => writes.filter((write) => write.store === "semenInventory");

afterEach(() => {
  stored.current = {};
  writes.length = 0;
});

describe("naming the bull at check-in", () => {
  it("saves the owner's straw on the drop-off as theirs, without touching the tank", async () => {
    const api = setUp();

    expect(await api.planBull(COW, { strawId: HERS })).toBe(true);

    expect(dropWrites()).toHaveLength(1);
    expect(dropWrites()[0]!.patch).toEqual({
      cows: [
        { animalId: COW, sireName: "Night Train", semenInventoryId: HERS, semenSource: "owner" },
      ],
    });
    expect(tankWrites()).toEqual([]);
  });

  it("keeps her calf, and calls one of our straws our stock", async () => {
    const api = setUp([{ animalId: COW, calfId: CALF, sireName: "Old Bull" }]);

    await api.planBull(COW, { strawId: OURS });

    expect(dropWrites()[0]!.patch).toEqual({
      cows: [
        {
          animalId: COW,
          sireName: "Dusty Road",
          semenInventoryId: OURS,
          semenSource: "stock",
          calfId: CALF,
        },
      ],
    });
  });

  it("takes a bull typed in, with no straw behind him", async () => {
    const api = setUp([{ animalId: COW, semenInventoryId: HERS, sireName: "Night Train" }]);

    await api.planBull(COW, { sireName: "  Rocky Top " });

    expect(dropWrites()[0]!.patch).toEqual({ cows: [{ animalId: COW, sireName: "Rocky Top" }] });
  });

  it("takes the plan off when nothing is picked", async () => {
    const api = setUp([{ animalId: COW, sireName: "Night Train", semenInventoryId: HERS }]);

    await api.planBull(COW, {});

    expect(dropWrites()[0]!.patch).toEqual({ cows: [{ animalId: COW }] });
  });

  it("refuses a cow that is on no open drop-off", async () => {
    const api = setUp();

    expect(await api.planBull("01ARZ3NDEKTSV4RRFFQ69G5FZZ" as Ulid, { strawId: HERS })).toBe(false);
    expect(writes).toEqual([]);
  });

  it("is the straw marking her bred draws, and she can still be bred to another", async () => {
    stored.current = {};
    const api = setUp([{ animalId: COW, sireName: "Night Train", semenInventoryId: HERS }]);

    await api.markBred(COW, new Date(2027, 2, 10));
    expect(tankWrites().map((write) => [write.id, write.patch])).toEqual([
      [HERS, { strawsOnHand: 3 }],
    ]);

    writes.length = 0;
    await api.markBred(COW, new Date(2027, 2, 11), { strawId: OURS });
    expect(tankWrites().map((write) => [write.id, write.patch])).toEqual([
      [OURS, { strawsOnHand: 1 }],
    ]);
  });
});
