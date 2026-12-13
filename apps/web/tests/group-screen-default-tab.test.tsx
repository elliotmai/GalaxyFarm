import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";
import type * as Cattle from "@galaxy-farm/module-cattle";

/**
 * The breeding group opens on the view the day calls for: Heats while a cow
 * needs breeding, the run sheet otherwise. The default is read once, when the
 * strip mounts, so the screen must not mount it until every store the choice
 * reads has answered (dropOffs, heats, breedings, and the rest in `use-group`).
 * A view named in the address, or tapped, always wins.
 */

type Store = { records: unknown[]; loading: boolean };

const stored = vi.hoisted(() => ({ current: {} as Record<string, Store> }));
const drawn = vi.hoisted(() => [] as string[]);

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => stored.current[store] ?? { records: [], loading: false },
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async () => ({ ok: false }),
    update: async () => ({ ok: false }),
    remove: async () => ({ ok: false }),
  }),
}));

// A cow needs breeding exactly when a heat is on file; the real protocol maths is
// not what this test is about.
vi.mock("@galaxy-farm/module-cattle", async (importOriginal) => {
  const actual = await importOriginal<typeof Cattle>();
  return {
    ...actual,
    catchList: (facts: { heats: readonly unknown[] }) =>
      facts.heats.length > 0 ? [{ kind: "breed" }] : [],
  };
});

vi.mock("../app/(admin)/admin/cattle/group/_components/today-panel", () => ({
  TodayPanel: () => {
    drawn.push("today");
    return <p>Run sheet panel</p>;
  },
}));
vi.mock("../app/(admin)/admin/cattle/group/_components/heats-panel", () => ({
  HeatsPanel: () => {
    drawn.push("heats");
    return <p>Heats panel</p>;
  },
}));
vi.mock("../app/(admin)/admin/cattle/group/_components/group-panel", () => ({
  GroupPanel: () => {
    drawn.push("group");
    return <p>Owners panel</p>;
  },
}));

const { GroupScreen } =
  await import("../app/(admin)/admin/cattle/group/_components/group-screen.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FP2" as Ulid;

const GROUP = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5G01",
  propertyId: PROPERTY,
  name: "June group",
  // Day 0, a protocol day, whenever the test runs: the run sheet's day.
  startsOn: new Date(),
  animalIds: [],
  createdAt: new Date("2026-11-20"),
  updatedAt: new Date("2026-11-20"),
};

const HEAT = { id: "01ARZ3NDEKTSV4RRFFQ69G5H01", propertyId: PROPERTY };

function settled(records: unknown[] = []): Store {
  return { records, loading: false };
}

/** Every store answered, with no heat on file, so the run sheet is the default. */
function allSettled(): Record<string, Store> {
  return {
    breedingGroups: settled([GROUP]),
    groupDropOffs: settled(),
    protocolStepLogs: settled(),
    animals: settled(),
    heatRecords: settled(),
    breedingRecords: settled(),
    calvingRecords: settled(),
    contacts: settled(),
    feedingPlans: settled(),
    zones: settled(),
    feedTypes: settled(),
    semenInventory: settled(),
  };
}

function view() {
  return <GroupScreen propertyId={PROPERTY} actorId={ACTOR} />;
}

afterEach(() => {
  stored.current = {};
  drawn.length = 0;
  window.history.replaceState(null, "", "/");
});

describe("the breeding group's default view", () => {
  it("draws no tabs while the heat reads are still loading", () => {
    stored.current = { ...allSettled(), heatRecords: { records: [], loading: true } };

    render(view());

    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(drawn).toEqual([]);
  });

  it("opens on Heats once the heat reads land, when a cow needs breeding", () => {
    stored.current = { ...allSettled(), heatRecords: { records: [], loading: true } };
    const { rerender } = render(view());

    stored.current = { ...allSettled(), heatRecords: settled([HEAT]) };
    rerender(view());

    expect(screen.getByRole("tab", { name: "Heats" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Run sheet" })).toHaveAttribute(
      "aria-selected",
      "false",
    );
    // The run sheet was never drawn as the default on the way.
    expect(drawn).not.toContain("today");
  });

  it("opens on the run sheet when nobody needs breeding", () => {
    stored.current = allSettled();

    render(view());

    expect(screen.getByRole("tab", { name: "Run sheet" })).toHaveAttribute("aria-selected", "true");
  });

  it("opens on Heats through heat watch and breeding days, before any heat is on file", () => {
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 3600_000);
    stored.current = {
      ...allSettled(),
      breedingGroups: settled([{ ...GROUP, startsOn: eightDaysAgo }]),
    };

    render(view());

    expect(screen.getByRole("tab", { name: "Heats" })).toHaveAttribute("aria-selected", "true");
  });

  it("draws the view the address names on the first render, not the default", () => {
    stored.current = { ...allSettled(), heatRecords: settled([HEAT]) };
    window.history.replaceState(null, "", `/admin/cattle/group#group`);

    render(view());

    expect(screen.getByRole("tab", { name: "Owners and cattle" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // Neither the default (Heats) nor the run sheet was ever drawn; the panel
    // may render twice, but only as the view the address names.
    expect(new Set(drawn)).toEqual(new Set(["group"]));
  });

  it("does not move a view somebody has tapped when a late record changes the default", async () => {
    const userEvent = (await import("@testing-library/user-event")).default;
    stored.current = allSettled();
    const { rerender } = render(view());

    await userEvent.click(screen.getByRole("tab", { name: "Owners and cattle" }));
    stored.current = { ...allSettled(), heatRecords: settled([HEAT]) };
    rerender(view());

    expect(screen.getByRole("tab", { name: "Owners and cattle" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(window.location.hash).toBe("#group");
  });
});
