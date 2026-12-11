import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";

/**
 * A candidate's status set from its panel writes at once, so the toast it
 * raises offers Undo. Passing a candidate also sets its plan to abandoned, and
 * Undo puts that back. Buying one makes a machine; Undo takes the machine back
 * to Trash and the candidate with it.
 */

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => undefined }),
}));

const calls = vi.hoisted(() => ({
  creates: [] as { store: string; input: Record<string, unknown> }[],
  updates: [] as { store: string; id: string; patch: Record<string, unknown> }[],
  removes: [] as { store: string; id: string; reason: string }[],
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: (store: string) => ({
    create: async (input: Record<string, unknown>) => {
      calls.creates.push({ store, input });
      return { ok: true, value: { id: MACHINE, ...input } };
    },
    update: async (id: string, patch: Record<string, unknown>) => {
      calls.updates.push({ store, id, patch });
      return { ok: true, value: { id, ...patch } };
    },
    remove: async (id: string, reason: string) => {
      calls.removes.push({ store, id, reason });
      return { ok: true, value: {} };
    },
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

const { EquipmentCandidatesScreen } =
  await import("../app/(admin)/admin/equipment/candidates/_components/equipment-candidates-screen.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const CAND = "01ARZ3NDEKTSV4RRFFQ69G5C01" as Ulid;
const MACHINE = "01ARZ3NDEKTSV4RRFFQ69G5M01" as Ulid;

const base = {
  propertyId: PROPERTY,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
};

const CANDIDATE = {
  ...base,
  id: CAND,
  domain: "equipment",
  title: "Used 4020 tractor",
  status: "watching",
  planStatus: "open",
  additionalCosts: [],
  firstSeen: new Date("2026-11-01"),
  photoKeys: [],
  pros: [],
  cons: [],
  domainDetail: {},
};

function tree() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <EquipmentCandidatesScreen propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>
  );
}

/** Opens the candidate's panel from its row, as a person would. The phone list and the table both carry the row. */
async function openPanel(user: ReturnType<typeof userEvent.setup>) {
  const [row] = screen.getAllByRole("button", { name: /Used 4020 tractor/ });
  await user.click(row as HTMLElement);
  return within(screen.getByRole("dialog"));
}

beforeEach(() => {
  calls.creates = [];
  calls.updates = [];
  calls.removes = [];
  stored.current = { purchaseCandidates: [CANDIDATE], roadmapItems: [], contacts: [] };
});

describe("a candidate's status, set from its panel", () => {
  it("Undo puts back the status and the plan it changed when passed on", async () => {
    const user = userEvent.setup();
    const { rerender } = render(tree());
    const panel = await openPanel(user);

    await user.selectOptions(panel.getByRole("combobox", { name: "Status" }), "passed");

    expect(calls.updates.at(-1)).toEqual({
      store: "purchaseCandidates",
      id: CAND,
      patch: { status: "passed", planStatus: "abandoned", abandonedReason: "Passed on it" },
    });

    stored.current = {
      ...stored.current,
      purchaseCandidates: [
        {
          ...CANDIDATE,
          status: "passed",
          planStatus: "abandoned",
          abandonedReason: "Passed on it",
        },
      ],
    };
    rerender(tree());
    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(calls.updates.at(-1)).toEqual({
      store: "purchaseCandidates",
      id: CAND,
      patch: { status: "watching", planStatus: "open", abandonedReason: undefined },
    });
  });

  it("Undo does not put back a status that has moved on since", async () => {
    const user = userEvent.setup();
    const { rerender } = render(tree());
    const panel = await openPanel(user);

    await user.selectOptions(panel.getByRole("combobox", { name: "Status" }), "passed");
    const writes = calls.updates.length;

    stored.current = {
      ...stored.current,
      purchaseCandidates: [{ ...CANDIDATE, status: "gone", planStatus: "abandoned" }],
    };
    rerender(tree());
    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(calls.updates.length).toBe(writes);
    expect(screen.getByText("Changed since, not undone")).toBeTruthy();
  });

  it("Undo of a purchase takes the machine back to Trash and the candidate with it", async () => {
    const user = userEvent.setup();
    const { rerender } = render(tree());
    const panel = await openPanel(user);

    await user.selectOptions(panel.getByRole("combobox", { name: "Status" }), "purchased");

    expect(calls.creates.at(-1)?.store).toBe("equipment");
    expect(calls.updates.at(-1)?.patch).toMatchObject({
      status: "purchased",
      planStatus: "realized",
      realizedAs: MACHINE,
    });

    stored.current = {
      ...stored.current,
      purchaseCandidates: [
        { ...CANDIDATE, status: "purchased", planStatus: "realized", realizedAs: MACHINE },
      ],
    };
    rerender(tree());
    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(calls.removes.at(-1)).toEqual({ store: "equipment", id: MACHINE, reason: "Undone" });
    expect(calls.updates.at(-1)).toEqual({
      store: "purchaseCandidates",
      id: CAND,
      patch: {
        status: "watching",
        planStatus: "open",
        realizedAs: undefined,
        realizedAt: undefined,
      },
    });
  });
});
