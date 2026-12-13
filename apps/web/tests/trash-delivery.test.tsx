import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";

/**
 * A deleted delivery to the processor, put back from Trash (CATTLE-R6).
 *
 * It comes back under the rule a new one is held to. A treatment written down
 * after the delivery was deleted can put that day inside a withdrawal, and a
 * restore must not be the way round a rule that has no override.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const STEER = "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid;
const DELIVERY = "01ARZ3NDEKTSV4RRFFQ69G5D01" as Ulid;

const stored = vi.hoisted(() => ({
  /** Every row a store holds, tombstones included. */
  rows: {} as Record<string, readonly Record<string, unknown>[]>,
  commits: [] as { store: string; after: Record<string, unknown> }[],
}));

// One engine and one router for the life of the test, as the app has: a new
// object on every render would restart the screen's reads and loop.
const engine = vi.hoisted(() => ({
  value: undefined as unknown,
  router: { replace: () => {}, push: () => {} },
  none: [] as readonly Record<string, unknown>[],
}));

vi.mock("@/app/_components/sync-provider", () => ({
  useSyncEngine: () => {
    engine.value ??= {
      syncNow: async () => {},
      store: {
        repository: (name: string) => ({
          observe: (
            _query: unknown,
            report: (records: readonly Record<string, unknown>[]) => void,
          ) => {
            report(stored.rows[name] ?? engine.none);
            return () => {};
          },
          findById: async (id: string) =>
            (stored.rows[name] ?? engine.none).find((row) => row["id"] === id),
          list: async () =>
            (stored.rows[name] ?? engine.none).filter((row) => row["deletedAt"] === undefined),
        }),
      },
    };
    return engine.value;
  },
}));

vi.mock("@/lib/local/commit", () => ({
  commitRecord: async (
    _local: unknown,
    change: { store: string; after: Record<string, unknown> },
  ) => {
    stored.commits.push({ store: change.store, after: change.after });
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => engine.router,
  usePathname: () => "/admin/settings/trash",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.rows[store] ?? engine.none, loading: false }),
}));

const { TrashScreen } = await import("../app/(admin)/admin/settings/_components/trash-screen.js");

const base = {
  propertyId: PROPERTY,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
};

const BRISKET = { ...base, id: STEER, species: "cattle", name: "Brisket", status: "active" };

/** Noon, `days` from today, as the forms save a day. */
function noon(days: number): Date {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(12, 0, 0, 0);
  return date;
}

/** A delivery ten days ago, deleted yesterday. */
const deleted = {
  ...base,
  id: DELIVERY,
  animalId: STEER,
  deliveredOn: noon(-10),
  cutLines: [],
  deletedAt: noon(-1),
};

function treatedOn(days: number) {
  return {
    ...base,
    id: "01ARZ3NDEKTSV4RRFFQ69G5H01",
    animalId: STEER,
    type: "treatment",
    date: noon(days),
    product: "Draxxin",
    withdrawalDays: 18,
  };
}

async function restore() {
  const user = userEvent.setup();
  render(
    <ToastProvider>
      <ConfirmProvider>
        <TrashScreen propertyId={PROPERTY} canPurge={false} />
      </ConfirmProvider>
    </ToastProvider>,
  );
  const row = (await screen.findAllByRole("listitem")).find((item) =>
    within(item).queryByRole("button", { name: "Restore" }),
  );
  if (row === undefined) throw new Error("no row to restore");
  await user.click(within(row).getByRole("button", { name: "Restore" }));
}

beforeEach(() => {
  stored.commits = [];
  window.location.hash = "";
});

describe("restoring a delivery to the processor from Trash", () => {
  it("is refused when a treatment since puts that day inside a withdrawal", async () => {
    // Written down after the delete, dated two days before the delivery.
    stored.rows = {
      animals: [BRISKET],
      processingRecords: [deleted],
      healthRecords: [treatedOn(-12)],
    };

    await restore();

    expect(await screen.findByText(/Not restored\. She was under withdrawal until/)).toBeTruthy();
    expect(stored.commits).toEqual([]);
  });

  it("comes back when she was clear that day", async () => {
    // Treated after the delivery day, so it does not count against it.
    stored.rows = {
      animals: [BRISKET],
      processingRecords: [deleted],
      healthRecords: [treatedOn(-3)],
    };

    await restore();

    expect(await screen.findByText(/restored$/)).toBeTruthy();
    expect(stored.commits).toHaveLength(1);
    expect(stored.commits[0]?.store).toBe("processingRecords");
    expect(stored.commits[0]?.after["deletedAt"]).toBeUndefined();
  });
});
