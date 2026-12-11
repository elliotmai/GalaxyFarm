import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";

/**
 * Closing an equipment roadmap line from its panel: "Mark achieved" and
 * "Drop it" write at once, so the toast they raise offers Undo, and Undo puts
 * back the status the line had.
 */

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
  useRecord: (store: string, id: string | undefined) => ({
    record: (stored.current[store] ?? []).find((r) => (r as { id: string }).id === id),
    loading: false,
  }),
}));

const saved = vi.hoisted(() => ({
  updated: [] as { id: string; patch: Record<string, unknown> }[],
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (input: Record<string, unknown>) => ({ ok: true, value: { id: "x", ...input } }),
    update: async (id: string, patch: Record<string, unknown>) => {
      saved.updated.push({ id, patch });
      return { ok: true, value: { id, ...patch } };
    },
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

const { EquipmentRoadmapScreen } =
  await import("../app/(admin)/admin/equipment/roadmap/_components/equipment-roadmap-screen.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const TRUCK = "01ARZ3NDEKTSV4RRFFQ69G5R01" as Ulid;

const ITEM = {
  id: TRUCK,
  propertyId: PROPERTY,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
  domain: "equipment",
  type: "wishlist",
  title: "Three-quarter-ton truck",
  priority: "want",
  status: "open",
};

function tree() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <EquipmentRoadmapScreen propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>
  );
}

function view() {
  return render(tree());
}

beforeEach(() => {
  saved.updated = [];
  stored.current = { roadmapItems: [ITEM], purchaseCandidates: [] };
});

describe("closing an equipment roadmap line", () => {
  it("Mark achieved writes the status, and Undo puts the line back open", async () => {
    const user = userEvent.setup();
    const { rerender } = view();

    await user.click(screen.getByRole("button", { name: "Edit Three-quarter-ton truck" }));
    const panel = screen.getByRole("dialog");
    await user.click(within(panel).getByRole("button", { name: "Mark achieved" }));

    expect(saved.updated.at(-1)).toEqual({ id: TRUCK, patch: { status: "achieved" } });
    expect(screen.getByText("Three-quarter-ton truck · achieved")).toBeTruthy();

    // The device now holds the achieved line, as it would after the write.
    stored.current = { ...stored.current, roadmapItems: [{ ...ITEM, status: "achieved" }] };
    rerender(tree());
    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(saved.updated.at(-1)).toEqual({ id: TRUCK, patch: { status: "open" } });
  });

  it("Undo does not reopen a line another device has since dropped", async () => {
    const user = userEvent.setup();
    const { rerender } = view();

    await user.click(screen.getByRole("button", { name: "Edit Three-quarter-ton truck" }));
    const panel = screen.getByRole("dialog");
    await user.click(within(panel).getByRole("button", { name: "Mark achieved" }));
    const writes = saved.updated.length;

    stored.current = { ...stored.current, roadmapItems: [{ ...ITEM, status: "dropped" }] };
    rerender(tree());
    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(saved.updated.length).toBe(writes);
    expect(screen.getByText("Changed since, not undone")).toBeTruthy();
  });
});
