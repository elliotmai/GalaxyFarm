import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";
import type { Equipment } from "@galaxy-farm/module-equipment";
import type { SupplyItem, SupplyPurchase } from "@galaxy-farm/module-supplies";

/**
 * One shelf (build step 16): an engine part comes off the shelf with the
 * service that used it, refused when the shelf does not hold it, and goes back
 * when the service is deleted. Made-up items and machines.
 */

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));
vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
}));

const calls = vi.hoisted(() => ({
  creates: [] as { store: string; input: Record<string, unknown> }[],
  removes: [] as { store: string; id: string }[],
  restores: [] as { store: string; id: string }[],
  next: 0,
}));
vi.mock("@/lib/local/mutations", () => ({
  useMutations: (store: string) => ({
    create: async (input: Record<string, unknown>) => {
      calls.creates.push({ store, input });
      calls.next += 1;
      return {
        ok: true,
        value: { id: `01ARZ3NDEKTSV4RRFFQ69G5X${String(calls.next).padStart(2, "0")}`, ...input },
      };
    },
    update: async (id: string, patch: Record<string, unknown>) => ({
      ok: true,
      value: { id, ...patch },
    }),
    remove: async (id: string) => {
      calls.removes.push({ store, id });
      return { ok: true, value: {} };
    },
    restoreRecord: async (id: string) => {
      calls.restores.push({ store, id });
      return { ok: true, value: {} };
    },
  }),
}));

const { useShelf } = await import("../lib/shelf.js");
const { ServiceForm } =
  await import("../app/(admin)/admin/equipment/[id]/_components/equipment-forms.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const base = {
  propertyId: PROPERTY,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
};

const FILTER: SupplyItem = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5S01" as Ulid,
  name: "Oil filter",
  kind: "consumable",
  category: "engine_parts",
  unit: "each",
  openingQty: 1,
  reorderThreshold: 1,
  partNumber: "AB-123",
};
const BOUGHT: SupplyPurchase = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5P01" as Ulid,
  supplyItemId: FILTER.id,
  quantity: 1,
  purchasedOn: new Date("2026-11-01"),
};
const TRACTOR: Equipment = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5M01" as Ulid,
  name: "Blue tractor",
  category: "vehicle",
  status: "in_service",
  photoKeys: [],
};

beforeEach(() => {
  calls.creates = [];
  calls.removes = [];
  calls.restores = [];
  calls.next = 0;
  stored.current = { supplyItems: [FILTER], supplyPurchases: [BOUGHT], supplyUsage: [] };
});

describe("the shelf as the work sees it", () => {
  it("offers engine parts first with the part number and what is on hand", () => {
    const { result } = renderHook(() => useShelf(PROPERTY, ACTOR));
    expect(result.current.options(["engine_parts"])).toEqual([
      { value: FILTER.id, label: "Oil filter, part AB-123, 2 each on hand" },
    ]);
  });

  it("lists only the asked categories when told to, so the garden never offers engine oil", () => {
    const { result } = renderHook(() => useShelf(PROPERTY, ACTOR));
    expect(result.current.options(["sprays"], { only: true })).toEqual([]);
  });

  it("refuses more than the shelf holds, and an empty line", () => {
    const { result } = renderHook(() => useShelf(PROPERTY, ACTOR));
    expect(result.current.refusal([{ itemId: FILTER.id, quantity: "3" }])).toMatch(
      /^Only 2 each of Oil filter on the shelf/,
    );
    expect(result.current.refusal([{ itemId: "", quantity: "1" }])).toMatch(/Pick the item/);
    expect(result.current.refusal([{ itemId: FILTER.id, quantity: "2" }])).toBeUndefined();
  });

  it("puts back what a deleted entry took, and gives the ids for Undo", async () => {
    stored.current = {
      ...stored.current,
      supplyUsage: [
        {
          ...base,
          id: "01ARZ3NDEKTSV4RRFFQ69G5U01",
          supplyItemId: FILTER.id,
          quantity: 1,
          usedOn: new Date(),
          recordId: "01ARZ3NDEKTSV4RRFFQ69G5L01",
        },
      ],
    };
    const { result } = renderHook(() => useShelf(PROPERTY, ACTOR));
    const back = await result.current.putBack("01ARZ3NDEKTSV4RRFFQ69G5L01" as Ulid, "deleted");
    expect(back).toEqual({ returned: ["01ARZ3NDEKTSV4RRFFQ69G5U01"], failed: 0 });
    expect(calls.removes).toEqual([{ store: "supplyUsage", id: "01ARZ3NDEKTSV4RRFFQ69G5U01" }]);
  });
});

function Service() {
  const shelf = useShelf(PROPERTY, ACTOR);
  return (
    <ToastProvider>
      <ConfirmProvider>
        <ServiceForm
          machine={TRACTOR}
          propertyId={PROPERTY}
          actorId={ACTOR}
          onClose={() => undefined}
          rules={[]}
          hours={undefined}
          miles={undefined}
          shelf={shelf}
        />
      </ConfirmProvider>
    </ToastProvider>
  );
}

describe("a service takes its parts off the shelf (EQUIP-R9)", () => {
  it("writes the service, then the part against it", async () => {
    const user = userEvent.setup();
    render(<Service />);
    await user.type(screen.getByRole("textbox", { name: /^Job/ }), "Oil change");
    await user.click(screen.getByRole("button", { name: "Add a part from the shelf" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Part 1" }), FILTER.id);
    await user.click(screen.getByRole("button", { name: "Record service" }));

    const [service, use] = calls.creates;
    expect(service?.store).toBe("maintenanceLogs");
    expect(use).toMatchObject({
      store: "supplyUsage",
      input: {
        supplyItemId: FILTER.id,
        quantity: 1,
        recordId: "01ARZ3NDEKTSV4RRFFQ69G5X01",
        notes: "Blue tractor: Oil change",
      },
    });
    expect(await screen.findByText("Service recorded, 1 part off the shelf")).toBeInTheDocument();
  });

  it("refuses before writing anything when the shelf is short", async () => {
    const user = userEvent.setup();
    render(<Service />);
    await user.type(screen.getByRole("textbox", { name: /^Job/ }), "Oil change");
    await user.click(screen.getByRole("button", { name: "Add a part from the shelf" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Part 1" }), FILTER.id);
    const many = screen.getByRole("spinbutton", { name: /How many/ });
    await user.clear(many);
    await user.type(many, "5");
    await user.click(screen.getByRole("button", { name: "Record service" }));

    expect(await screen.findByText(/Only 2 each of Oil filter on the shelf/)).toBeInTheDocument();
    expect(calls.creates).toHaveLength(0);
  });
});

describe("one save at a time", () => {
  it("takes the part once when Record service is pressed twice", async () => {
    const user = userEvent.setup();
    render(<Service />);
    await user.type(screen.getByRole("textbox", { name: /^Job/ }), "Oil change");
    await user.click(screen.getByRole("button", { name: "Add a part from the shelf" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Part 1" }), FILTER.id);
    const record = screen.getByRole("button", { name: "Record service" });
    // Both in the same tick, before the first save has written anything.
    fireEvent.click(record);
    fireEvent.click(record);
    expect(await screen.findAllByText("Service recorded, 1 part off the shelf")).toHaveLength(1);
    expect(calls.creates.filter((call) => call.store === "supplyUsage")).toHaveLength(1);
  });
});
