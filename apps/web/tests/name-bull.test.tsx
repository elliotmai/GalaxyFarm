import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

/**
 * The bull entered after the breeding (AI-R3, spec decision 96): he taps Bred,
 * writes the bull on his sheet, and the office enters it from the photo. The
 * straw leaves the tank count then, and a changed bull moves one straw, not
 * two. Every name here is made up.
 */

type Store = { records: unknown[]; loading: boolean };
type Write = { store: string; id: string; patch: Record<string, unknown> };

const stored = vi.hoisted(() => ({ current: {} as Record<string, Store> }));
const writes = vi.hoisted(() => [] as Write[]);
const refuse = vi.hoisted(() => ({ store: "" }));
const made = vi.hoisted(() => ({ id: "" }));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => stored.current[store] ?? { records: [], loading: false },
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: (store: string) => ({
    create: async (input: object) => ({ ok: true, value: { id: made.id, ...input } }),
    update: async (id: string, patch: Record<string, unknown>) => {
      if (refuse.store === store) return { ok: false, error: { kind: "storage" } };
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
const COW = "01ARZ3NDEKTSV4RRFFQ69G5FA1" as Ulid;
const BREEDING = "01ARZ3NDEKTSV4RRFFQ69G5FB1" as Ulid;
const STRAW_A = "01ARZ3NDEKTSV4RRFFQ69G5FS1" as Ulid;
const STRAW_B = "01ARZ3NDEKTSV4RRFFQ69G5FS2" as Ulid;
const ANCESTOR = "01ARZ3NDEKTSV4RRFFQ69G5FX1" as Ulid;

const base = {
  propertyId: PROPERTY,
  createdAt: new Date(2027, 1, 1),
  updatedAt: new Date(2027, 1, 1),
};

function straw(id: Ulid, sireName: string, strawsOnHand: number, more: object = {}) {
  return { ...base, id, sireName, strawsOnHand, ...more };
}

function setUp(breeding: object, straws: object[]) {
  stored.current = {
    breedingGroups: {
      records: [
        { ...base, id: GROUP, name: "Spring round", startsOn: new Date(2027, 2, 1), animalIds: [] },
      ],
      loading: false,
    },
    breedingRecords: {
      records: [
        {
          ...base,
          id: BREEDING,
          damId: COW,
          method: "AI",
          date: new Date(2027, 2, 10),
          groupId: GROUP,
          ...breeding,
        },
      ],
      loading: false,
    },
    semenInventory: { records: straws, loading: false },
  };
  return renderHook(() => useGroup(PROPERTY, ACTOR, GROUP)).result.current;
}

const breedingWrites = () => writes.filter((write) => write.store === "breedingRecords");
const tankWrites = () =>
  writes
    .filter((write) => write.store === "semenInventory")
    .map((write) => [write.id, write.patch]);

afterEach(() => {
  stored.current = {};
  writes.length = 0;
  refuse.store = "";
  made.id = "";
});

describe("naming the bull on a breeding already marked", () => {
  it("writes the straw, its bull's own references and his name, and draws the straw now", async () => {
    const api = setUp({}, [straw(STRAW_A, "Night Train", 3, { sireExternalId: ANCESTOR })]);

    const result = await api.nameBull(BREEDING, { strawId: STRAW_A });

    expect(result).toEqual({ ok: true, bull: "Night Train", tank: "2 straws of Night Train left" });
    expect(breedingWrites()).toEqual([
      {
        store: "breedingRecords",
        id: BREEDING,
        patch: {
          semenInventoryId: STRAW_A,
          bullId: undefined,
          sireExternalId: ANCESTOR,
          sireName: "Night Train",
        },
      },
    ]);
    expect(tankWrites()).toEqual([[STRAW_A, { strawsOnHand: 2 }]]);
  });

  it("takes a name typed in, and leaves the tank alone", async () => {
    const api = setUp({}, [straw(STRAW_A, "Night Train", 3)]);

    const result = await api.nameBull(BREEDING, { sireName: "  Dusty Road " });

    expect(result).toEqual({ ok: true, bull: "Dusty Road" });
    expect(breedingWrites()[0]?.patch).toEqual({
      semenInventoryId: undefined,
      bullId: undefined,
      sireExternalId: undefined,
      sireName: "Dusty Road",
    });
    expect(tankWrites()).toEqual([]);
  });

  it("moves one straw when the bull is changed: the old one back, the new one off", async () => {
    const api = setUp({ semenInventoryId: STRAW_A, sireName: "Night Train" }, [
      straw(STRAW_A, "Night Train", 2),
      straw(STRAW_B, "Dusty Road", 1),
    ]);

    const result = await api.nameBull(BREEDING, { strawId: STRAW_B });

    expect(result).toEqual({ ok: true, bull: "Dusty Road", tank: "0 straws of Dusty Road left" });
    expect(tankWrites()).toEqual([
      [STRAW_A, { strawsOnHand: 3 }],
      [STRAW_B, { strawsOnHand: 0 }],
    ]);
  });

  it("puts the straw back when the bull becomes a name the tank never held", async () => {
    const api = setUp(
      { semenInventoryId: STRAW_A, sireName: "Night Train", sireExternalId: ANCESTOR },
      [straw(STRAW_A, "Night Train", 2)],
    );

    await api.nameBull(BREEDING, { sireName: "Dusty Road" });

    // The straw's own references go with it: he is no longer that ancestor.
    expect(breedingWrites()[0]?.patch).toMatchObject({
      semenInventoryId: undefined,
      sireExternalId: undefined,
      sireName: "Dusty Road",
    });
    expect(tankWrites()).toEqual([[STRAW_A, { strawsOnHand: 3 }]]);
  });

  it("moves no straw when the same straw is saved again", async () => {
    const api = setUp({ semenInventoryId: STRAW_A, sireName: "Night Train" }, [
      straw(STRAW_A, "Night Train", 2),
    ]);

    const result = await api.nameBull(BREEDING, { strawId: STRAW_A });

    expect(result).toEqual({ ok: true, bull: "Night Train" });
    expect(tankWrites()).toEqual([]);
  });

  it("saves the bull even when the tank shows none of him, and says the tank was left alone", async () => {
    const api = setUp({}, [straw(STRAW_A, "Night Train", 0)]);

    const result = await api.nameBull(BREEDING, { strawId: STRAW_A });

    expect(result).toEqual({
      ok: true,
      bull: "Night Train",
      tank: "tank left alone, Night Train shows none on hand",
    });
    expect(breedingWrites()).toHaveLength(1);
    expect(tankWrites()).toEqual([]);
  });

  it("clears the bull, and returns his straw, when saved with none", async () => {
    const api = setUp({ semenInventoryId: STRAW_A, sireName: "Night Train" }, [
      straw(STRAW_A, "Night Train", 2),
    ]);

    const result = await api.nameBull(BREEDING, {});

    expect(result).toEqual({ ok: true, bull: undefined });
    expect(breedingWrites()[0]?.patch).toEqual({
      semenInventoryId: undefined,
      bullId: undefined,
      sireExternalId: undefined,
      sireName: undefined,
    });
    expect(tankWrites()).toEqual([[STRAW_A, { strawsOnHand: 3 }]]);
  });

  it("saves the bull and warns when the tank would not take the draw", async () => {
    const api = setUp({}, [straw(STRAW_A, "Night Train", 3)]);
    refuse.store = "semenInventory";

    expect(await api.nameBull(BREEDING, { strawId: STRAW_A })).toEqual({
      ok: true,
      bull: "Night Train",
      tank: "the tank count could not be updated",
      tankFailed: true,
    });
    expect(breedingWrites()).toHaveLength(1);
    expect(tankWrites()).toEqual([]);
  });

  it("saves the bull and warns when the old straw could not be put back", async () => {
    const api = setUp({ semenInventoryId: STRAW_A, sireName: "Night Train" }, [
      straw(STRAW_A, "Night Train", 2),
    ]);
    refuse.store = "semenInventory";

    expect(await api.nameBull(BREEDING, { sireName: "Dusty Road" })).toEqual({
      ok: true,
      bull: "Dusty Road",
      tank: "the tank count could not be updated",
      tankFailed: true,
    });
    expect(breedingWrites()).toHaveLength(1);
  });

  it("puts nothing back for a straw the tank never gave up", async () => {
    // The plan named an empty cane: the breeding kept the straw, the tank drew
    // nothing, and nothing has written the straw since before the breeding.
    const api = setUp({ semenInventoryId: STRAW_A, sireName: "Night Train" }, [
      straw(STRAW_A, "Night Train", 0, { updatedAt: new Date(2027, 0, 5) }),
    ]);

    expect(await api.nameBull(BREEDING, { sireName: "Dusty Road" })).toEqual({
      ok: true,
      bull: "Dusty Road",
    });
    expect(tankWrites()).toEqual([]);
  });

  it("touches no straw when the breeding could not be saved", async () => {
    const api = setUp({}, [straw(STRAW_A, "Night Train", 3)]);
    refuse.store = "breedingRecords";

    expect(await api.nameBull(BREEDING, { strawId: STRAW_A })).toEqual({ ok: false });
    expect(tankWrites()).toEqual([]);
  });

  it("refuses a breeding that is not on file", async () => {
    const api = setUp({}, []);

    expect(
      await api.nameBull("01ARZ3NDEKTSV4RRFFQ69G5FZZ" as Ulid, { sireName: "Dusty Road" }),
    ).toEqual({
      ok: false,
    });
    expect(writes).toEqual([]);
  });
});

describe("Undo on a breeding just marked, after its bull was named", () => {
  it("puts back the straw named since, once, and not one from before", async () => {
    made.id = BREEDING;
    stored.current = seed();
    const hook = renderHook(() => useGroup(PROPERTY, ACTOR, GROUP));
    // He marks her bred with no bull; the office names the straw off the sheet.
    await hook.result.current.markBred(COW, new Date(2027, 2, 10));
    await hook.result.current.nameBull(BREEDING, { strawId: STRAW_B });
    expect(tankWrites()).toEqual([[STRAW_B, { strawsOnHand: 0 }]]);
    // The screen catches up with the draw, as the device's own copy does.
    stored.current = {
      ...stored.current,
      semenInventory: {
        records: [
          straw(STRAW_A, "Night Train", 2),
          straw(STRAW_B, "Dusty Road", 0, { updatedAt: new Date(2027, 2, 11) }),
        ],
        loading: false,
      },
    };
    hook.rerender();

    await hook.result.current.undoBred(BREEDING);

    expect(tankWrites()).toEqual([
      [STRAW_B, { strawsOnHand: 0 }],
      [STRAW_B, { strawsOnHand: 1 }],
    ]);
  });
});

describe("Undo before the screen has caught up with the draw", () => {
  it("puts the straw back onto the count after the draw, not the one still on screen", async () => {
    made.id = BREEDING;
    const old = { updatedAt: new Date(2026, 0, 5) };
    stored.current = {
      ...seed(),
      semenInventory: {
        records: [straw(STRAW_A, "Night Train", 2, old), straw(STRAW_B, "Dusty Road", 1, old)],
        loading: false,
      },
    };
    const hook = renderHook(() => useGroup(PROPERTY, ACTOR, GROUP));
    await hook.result.current.markBred(COW, new Date(2027, 2, 10));
    await hook.result.current.nameBull(BREEDING, { strawId: STRAW_B });

    // The screen still shows one on hand, as it did before the draw.
    await hook.result.current.undoBred(BREEDING);

    expect(tankWrites()).toEqual([
      [STRAW_B, { strawsOnHand: 0 }],
      [STRAW_B, { strawsOnHand: 1 }],
    ]);
  });
});

function seed(): Record<string, Store> {
  return {
    breedingGroups: {
      records: [
        { ...base, id: GROUP, name: "Spring round", startsOn: new Date(2027, 2, 1), animalIds: [] },
      ],
      loading: false,
    },
    breedingRecords: {
      records: [
        {
          ...base,
          id: BREEDING,
          damId: COW,
          method: "AI",
          date: new Date(2027, 2, 10),
          groupId: GROUP,
        },
      ],
      loading: false,
    },
    semenInventory: {
      records: [straw(STRAW_A, "Night Train", 2), straw(STRAW_B, "Dusty Road", 1)],
      loading: false,
    },
  };
}
