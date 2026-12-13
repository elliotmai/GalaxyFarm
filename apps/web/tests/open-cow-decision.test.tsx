import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Animal, Ulid } from "@galaxy-farm/core";
import type { BreedingRecord } from "@galaxy-farm/module-cattle";

/**
 * An open cow goes to the cull or re-breed list in one tap, and the choice is
 * kept on her check (CATTLE-R14).
 */

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));
const updates = vi.hoisted(() => ({ calls: [] as [string, unknown][] }));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
  useRecord: () => ({ record: undefined, loading: false }),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async () => ({ ok: true, value: {} }),
    update: async (id: string, patch: unknown) => {
      updates.calls.push([id, patch]);
      return { ok: true, value: {} };
    },
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
  usePathname: () => "/admin/cattle/breeding",
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}));

const { BreedingScreen } =
  await import("../app/(admin)/admin/cattle/breeding/_components/breeding-screen.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const base = {
  propertyId: PROPERTY,
  createdAt: new Date("2026-02-14"),
  updatedAt: new Date("2026-02-14"),
};

const COW = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid,
  species: "cattle",
  name: "Vega",
  tagNumber: "7001",
  sex: "female",
  dobIsEstimate: false,
  status: "active",
  ownership: "own",
  safetyLevel: 1,
  photoKeys: [],
} as Animal;

const OPEN = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5B01" as Ulid,
  damId: COW.id,
  method: "AI",
  sireName: "Test Bull",
  date: new Date("2026-02-14"),
  pregCheck: { date: new Date("2026-03-25"), result: "open", method: "ultrasound" },
} as BreedingRecord;

function view() {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <BreedingScreen propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

const openList = () =>
  within(screen.getByRole("heading", { name: "Came back open" }).closest("section") as HTMLElement);

beforeEach(() => {
  updates.calls = [];
  stored.current = { animals: [COW], breedingRecords: [OPEN], calvingRecords: [] };
});

describe("Came back open", () => {
  it("culls her in one tap and keeps the rest of her check", async () => {
    view();
    expect(openList().getByText("Undecided")).toBeTruthy();

    fireEvent.click(openList().getByRole("button", { name: "Cull Vega 7001" }));
    await vi.waitFor(() => expect(updates.calls).toHaveLength(1));

    const [id, patch] = updates.calls[0] as [string, { pregCheck: Record<string, unknown> }];
    expect(id).toBe(OPEN.id);
    expect(patch.pregCheck).toMatchObject({
      result: "open",
      method: "ultrasound",
      decision: "cull",
    });
  });

  it("shows a cow marked to cull as such, with Re-breed to take her off", () => {
    stored.current = {
      ...stored.current,
      breedingRecords: [{ ...OPEN, pregCheck: { ...OPEN.pregCheck!, decision: "cull" } }],
    };
    view();
    expect(openList().getByText("To cull")).toBeTruthy();
    expect(openList().getByRole("button", { name: "Re-breed Vega 7001" })).toBeTruthy();
    // Still there, so focus is not lost, but says why it does nothing.
    expect(openList().getByRole("button", { name: "Cull Vega 7001" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("leaves out a cow who has already gone", () => {
    stored.current = { ...stored.current, animals: [{ ...COW, status: "sold" }] };
    view();
    expect(screen.queryByRole("heading", { name: "Came back open" })).toBeNull();
  });
});
