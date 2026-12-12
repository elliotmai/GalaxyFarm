import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";
import type { GroupDropOff } from "@galaxy-farm/module-cattle";

/**
 * A group's draft is built from the orders, the straws, the ticks, the
 * breedings and the health log. The Invoices screen builds one as soon as the
 * hook says it has loaded, so the hook must not say so while any of them is
 * still on its way: a draft built early is short of lines, and it is kept.
 */

const loadingStores = vi.hoisted(() => new Set<string>());

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: [], loading: loadingStores.has(store) }),
}));

const create = vi.hoisted(() => vi.fn());

vi.mock("@/lib/local/mutations", () => ({ useMutations: () => ({ create }) }));

const { useInvoicing } = await import("../lib/invoicing.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;

const DROP = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5FD1",
  propertyId: PROPERTY,
  groupId: "01ARZ3NDEKTSV4RRFFQ69G5FG1",
  ownerId: "01ARZ3NDEKTSV4RRFFQ69G5FC1",
  droppedOffOn: new Date("2026-11-20T12:00:00"),
  pickedUpOn: new Date("2026-12-01T12:00:00"),
  animalIds: [],
  cows: [],
} as unknown as GroupDropOff;

beforeEach(() => {
  loadingStores.clear();
  create.mockReset();
  create.mockResolvedValue({ ok: false, error: { kind: "invariant", message: "not used" } });
});

describe("useInvoicing: loaded", () => {
  it("is loaded once every store a draft reads has loaded", () => {
    const { result } = renderHook(() => useInvoicing(PROPERTY, ACTOR));

    expect(result.current.loading).toBe(false);
  });

  it.each([
    "semenOrders",
    "invoiceDrafts",
    "semenInventory",
    "protocolStepLogs",
    "breedingRecords",
    "healthRecords",
  ])("is still loading while %s is", (store) => {
    loadingStores.add(store);
    const { result } = renderHook(() => useInvoicing(PROPERTY, ACTOR));

    expect(result.current.loading).toBe(true);
  });

  it("turns a Build away while a store is loading, whoever asks, and writes nothing", async () => {
    loadingStores.add("healthRecords");
    const { result } = renderHook(() => useInvoicing(PROPERTY, ACTOR));

    const made = await result.current.buildDraft({ drop: DROP, animals: [], contacts: [] });

    expect(made).toEqual({
      ok: false,
      error: {
        kind: "blocked",
        message: "The records are still loading. Try again in a moment.",
        blockedBy: [],
      },
    });
    expect(create).not.toHaveBeenCalled();
  });

  it("builds once everything has loaded", async () => {
    const { result } = renderHook(() => useInvoicing(PROPERTY, ACTOR));

    await result.current.buildDraft({ drop: DROP, animals: [], contacts: [] });

    expect(create).toHaveBeenCalledTimes(1);
  });
});
