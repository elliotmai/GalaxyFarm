import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";
import type { HealthRecord } from "@galaxy-farm/module-cattle";

/**
 * A pet's medicine on Today (PETS-R7, flow 2): the row logs today's date and
 * the product from last time in one tap, and says so with Undo. A vaccine is
 * not logged this way (its lot and its vet belong on the pet's page), and
 * neither is anything given to cattle, where a withdrawal rides on the record.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));
const writes = vi.hoisted(() => ({
  created: [] as Record<string, unknown>[],
  removed: [] as { id: string; reason: string }[],
  refuse: false,
}));

vi.mock("@/app/(breeder)/breeder/_actions", () => ({
  addOfficeNote: vi.fn(),
  wipeOfficeNote: vi.fn(),
  pinOfficeNote: vi.fn(),
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
  useRecord: () => ({ record: undefined, loading: false }),
  useStoresReady: () => true,
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (fields: Record<string, unknown>) => {
      if (writes.refuse) return { ok: false, error: { kind: "validation", issues: [] } };
      writes.created.push(fields);
      return { ok: true, value: { id: "01ARZ3NDEKTSV4RRFFQ69G5NEW", ...fields } };
    },
    update: async () => ({ ok: true, value: {} }),
    remove: async (id: string, reason: string) => {
      writes.removed.push({ id, reason });
      return { ok: true, value: {} };
    },
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => {} }),
}));

vi.mock("@/app/_components/sync-provider", () => ({
  useSync: () => ({
    offline: false,
    problem: undefined,
    syncing: false,
    pending: 0,
    stuck: 0,
    retryStuck: async () => {},
  }),
  useSyncEngine: () => ({ store: undefined, syncNow: async () => {}, retryStuck: async () => {} }),
}));

const { ToastProvider, ConfirmProvider } = await import("@galaxy-farm/ui");
const { Dashboard } = await import("../app/(admin)/admin/_components/dashboard.js");

const DAY = 86_400_000;
const NOW = Date.now();
const base = (n: number) => ({
  id: `01ARZ3NDEKTSV4RRFFQ69G5${String(n).padStart(3, "0")}` as Ulid,
  propertyId: PROPERTY,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
});

const animal = (n: number, species: string, name: string) =>
  ({
    ...base(n),
    species,
    name,
    sex: "female",
    dobIsEstimate: true,
    status: "active",
    ownership: "own",
    safetyLevel: 1,
    photoKeys: [],
  }) as unknown as Animal;

/** Today starts from the farm's places: with none it only asks for the first one. */
const YARD = {
  ...base(900),
  name: "Yard",
  type: "pasture",
  indoor: false,
  baselineSafetyLevel: 1,
  waterSourceIds: [],
  resting: false,
  active: true,
};

const DOG = animal(1, "dog", "Biscuit");
const COW = animal(2, "cattle", "Juniper");

/** Given thirty-one days ago with the next one due thirty days on: due yesterday. */
const record = (n: number, fields: Partial<HealthRecord>) =>
  ({
    ...base(n),
    animalId: DOG.id,
    type: "treatment",
    date: new Date(NOW - 31 * DAY),
    boosterDueOn: new Date(NOW - DAY),
    ...fields,
  }) as HealthRecord;

const CHEW = record(10, { product: "Heartworm chew" });

function view(health: readonly HealthRecord[]) {
  stored.current = { zones: [YARD], animals: [DOG, COW], healthRecords: health };
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <Dashboard propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  writes.created = [];
  writes.removed = [];
  writes.refuse = false;
});

describe("a pet's medicine on Today", () => {
  it("logs the dose from the row in one tap: today, and the product from last time", async () => {
    view([CHEW]);

    await userEvent.click(await screen.findByRole("button", { name: /^Given: Biscuit/ }));

    expect(writes.created).toHaveLength(1);
    const made = writes.created[0] as unknown as HealthRecord;
    expect(made).toMatchObject({
      animalId: DOG.id,
      type: "treatment",
      product: "Heartworm chew",
    });
    expect(Math.abs(new Date(made.date).getTime() - Date.now())).toBeLessThan(60_000);
    // The one after it is as far ahead as the last one was.
    expect(
      Math.round(
        (new Date(made.boosterDueOn as Date).getTime() - new Date(made.date).getTime()) / DAY,
      ),
    ).toBe(30);
  });

  it("says so, and Undo takes that dose back", async () => {
    view([CHEW]);

    await userEvent.click(await screen.findByRole("button", { name: /^Given: Biscuit/ }));
    expect(await screen.findByText("Biscuit: Heartworm chew given")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(writes.removed).toEqual([{ id: "01ARZ3NDEKTSV4RRFFQ69G5NEW", reason: "Undone" }]);
  });

  it("says the dose did not save, and logs nothing", async () => {
    writes.refuse = true;
    view([CHEW]);

    await userEvent.click(await screen.findByRole("button", { name: /^Given: Biscuit/ }));

    expect(await screen.findByText("That dose could not be saved. Try again.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("opens a vaccine, and anything given to cattle, instead of logging it", async () => {
    view([
      record(11, { type: "vaccination", product: "Rabies" }),
      record(12, { animalId: COW.id, product: "Draxxin" }),
    ]);

    expect(await screen.findByRole("link", { name: /^Open: Biscuit/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Open: Juniper/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Given:/ })).toBeNull();
  });
});
