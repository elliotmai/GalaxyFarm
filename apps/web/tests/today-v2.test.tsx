import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  endOfDay,
  feedingChoreId,
  type ChoreTemplate,
  type FeedingPlan,
  type Task,
  type Ulid,
  type Zone,
} from "@galaxy-farm/core";

/**
 * The Today screen's feeding and chores (spec §7).
 *
 * The lists are the barn kiosk's day sheet, split into feeding and chores, and
 * each ticked line says who and when — the thing somebody away from the place
 * opens the phone to find out. A kiosk tick is attributed to the screen and a
 * phone tick to the person, so both resolve through the same names map.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const PARTNER = "01ARZ3NDEKTSV4RRFFQ69G5FU2" as Ulid;
const KIOSK = "01ARZ3NDEKTSV4RRFFQ69G5FK1" as Ulid;
const STRANGER = "01ARZ3NDEKTSV4RRFFQ69G5FU9" as Ulid;

const stored = vi.hoisted(() => ({
  current: {} as Record<string, readonly unknown[]>,
}));

// The office whiteboard on Today writes through the breeder's server actions,
// which load next-auth; nothing here presses them.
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

const writes = vi.hoisted(() => ({
  update: vi.fn(async (..._args: unknown[]) => ({ ok: true, value: {} })),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async () => ({ ok: true, value: {} }),
    update: writes.update,
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

const navigation = vi.hoisted(() => ({ pushed: [] as string[] }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: (href: string) => navigation.pushed.push(href) }),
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
  useSyncEngine: () => ({
    store: undefined,
    syncNow: async () => {},
    retryStuck: async () => {},
  }),
}));

const { ToastProvider, ConfirmProvider } = await import("@galaxy-farm/ui");
const { Dashboard } = await import("../app/(admin)/admin/_components/dashboard.js");

const NOW = new Date();
const at = (hour: number, minute: number) => {
  const date = new Date(NOW);
  date.setHours(hour, minute, 0, 0);
  return date;
};
const clock = (date: Date) =>
  date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

const base = (n: number) => ({
  id: `01ARZ3NDEKTSV4RRFFQ69G5${String(n).padStart(3, "0")}` as Ulid,
  propertyId: PROPERTY,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
});

const ZONE = {
  ...base(900),
  name: "North Trap",
  type: "pasture",
  indoor: false,
  baselineSafetyLevel: 1,
  waterSourceIds: [],
  resting: false,
  active: true,
} as Zone;

function plan(n: number, name: string): FeedingPlan {
  return {
    ...base(n),
    name,
    species: "cattle",
    animalIds: [base(n + 50).id],
    flockIds: [],
    portion: "each",
    lines: [
      {
        feedTypeId: base(899).id,
        amount: { amount: 2, unit: "scoop" },
        frequency: "once_daily",
        timeOfDay: "morning",
      },
    ],
    active: true,
  } as FeedingPlan;
}

function task(n: number, fields: Partial<Task> & Pick<Task, "title">): Task {
  return { ...base(n), dueAt: endOfDay(NOW), ...fields } as Task;
}

const SENIOR = plan(10, "Senior ration");
const SHOW = plan(11, "Show calf ration");

function view(names?: Promise<Record<string, string>>) {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <Dashboard propertyId={PROPERTY} actorId={ACTOR} names={names} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

function section(name: string) {
  return screen.getByRole("heading", { name: new RegExp(`^${name}`) }).closest("section")!;
}

beforeEach(() => {
  stored.current = {
    zones: [ZONE],
    animals: [],
    zoneAssignments: [],
    waterSources: [],
    feedingPlans: [SENIOR, SHOW],
    choreTemplates: [
      {
        ...base(20),
        title: "Collect eggs",
        recurrence: "daily",
        recurrenceDays: [],
        active: true,
      } as ChoreTemplate,
    ],
    tasks: [
      // The senior ration, ticked at the barn kiosk — the row keeps the
      // occurrence's key, which is how it is still a feeding.
      task(30, {
        title: "Senior ration",
        sourceKey: feedingChoreId(
          { place: { kind: "plan", planId: SENIOR.id }, timeOfDay: "morning" },
          NOW,
        ),
        dueAt: at(11, 0),
        completedAt: at(6, 40),
        completedBy: KIOSK,
      }),
      task(31, { title: "Check Rosie", completedAt: at(7, 5), completedBy: ACTOR }),
      task(32, { title: "Tank covers on", completedAt: at(8, 15), completedBy: PARTNER }),
      task(33, { title: "Oil the gate", completedAt: at(9, 30), completedBy: STRANGER }),
    ],
  };
});

describe("the Today lists", () => {
  it("counts the whole day sheet, the same number the kiosk shows", () => {
    view();

    // One morning feeding round (half done), one template chore and three
    // written-down chores; three ticked.
    expect(screen.getByText("3 of 5 done")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "3");
  });

  it("folds feeding into one round per part of the day, the ticked pen included", () => {
    view();

    const feeding = within(section("Feeding"));
    expect(feeding.getByText("Morning cattle feeding")).toBeInTheDocument();
    expect(feeding.getByText(/1 of 2 fed · Show calf ration left/)).toBeInTheDocument();
    expect(feeding.queryByText("Senior ration")).toBeNull();
    expect(feeding.queryByText("Collect eggs")).toBeNull();

    const chores = within(section("Chores"));
    expect(chores.getByText("Collect eggs")).toBeInTheDocument();
    expect(chores.getByText("Check Rosie")).toBeInTheDocument();
    expect(chores.queryByText("Senior ration")).toBeNull();
  });

  it("opens a round to its pens and amounts without ticking it", async () => {
    view();

    const feeding = within(section("Feeding"));
    await userEvent.click(
      feeding.getByRole("button", { name: "Show Morning cattle feeding pens and amounts" }),
    );

    expect(feeding.getByText("Senior ration")).toBeInTheDocument();
    expect(feeding.getByText("Show calf ration")).toBeInTheDocument();
    expect(feeding.getByLabelText("Fed")).toBeInTheDocument();
    expect(feeding.getByLabelText("Not fed yet")).toBeInTheDocument();
    expect(feeding.getByRole("link", { name: /Feed page/ })).toHaveAttribute("href", "/admin/feed");
    expect(feeding.getByRole("checkbox", { name: /Morning cattle feeding/ })).not.toBeChecked();
  });

  it("says who ticked each row and when", async () => {
    // The show calves fed at the kiosk too: the round is done, credited to
    // the last pen's tick.
    stored.current = {
      ...stored.current,
      tasks: [
        ...(stored.current["tasks"] as Task[]),
        task(34, {
          title: "Show calf ration",
          sourceKey: feedingChoreId(
            { place: { kind: "plan", planId: SHOW.id }, timeOfDay: "morning" },
            NOW,
          ),
          dueAt: at(11, 0),
          completedAt: at(6, 40),
          completedBy: KIOSK,
        }),
      ],
    };
    // Already settled, and tagged the way React's `use` reads a settled
    // promise, so the names render on the first pass. A bare
    // `Promise.resolve` leaves the row on its fallback until React's retry
    // is flushed, which under act only sometimes happens within the wait —
    // this test failed on its own (`-t`) on main as well.
    const known = { [PARTNER]: "Sam", [KIOSK]: "Barn kiosk" };
    view(Object.assign(Promise.resolve(known), { status: "fulfilled", value: known }));

    expect(await screen.findByText(`Done by Barn kiosk · ${clock(at(6, 40))}`)).toBeInTheDocument();
    expect(screen.getByText(`Done by Sam · ${clock(at(8, 15))}`)).toBeInTheDocument();
    expect(screen.getByText(`Done by You · ${clock(at(7, 5))}`)).toBeInTheDocument();
    // Somebody the names map does not know: the time still stands.
    expect(screen.getByText(`Done · ${clock(at(9, 30))}`)).toBeInTheDocument();
  });

  it("still says when without the names", () => {
    view();

    expect(screen.getByText(`Done · ${clock(at(8, 15))}`)).toBeInTheDocument();
    expect(screen.getByText(`Done by You · ${clock(at(7, 5))}`)).toBeInTheDocument();
  });
});

describe("open work first (audit B1)", () => {
  /** The morning round finished: every feeding done, chores still open. */
  const fed = () => {
    stored.current = {
      ...stored.current,
      tasks: [
        ...(stored.current["tasks"] as Task[]),
        task(34, {
          title: "Show calf ration",
          sourceKey: feedingChoreId(
            { place: { kind: "plan", planId: SHOW.id }, timeOfDay: "morning" },
            NOW,
          ),
          dueAt: at(11, 0),
          completedAt: at(6, 40),
          completedBy: KIOSK,
        }),
      ],
    };
  };

  it("folds a finished list to one line, under the list with work left", async () => {
    fed();
    view();

    const feeding = section("Feeding");
    expect(within(feeding).getByRole("heading")).toHaveTextContent("Feeding · 1 of 1 done");
    expect(within(feeding).getByRole("list", { hidden: true })).not.toBeVisible();
    // Chores still has the eggs to collect, so it is read first.
    expect(
      section("Chores").compareDocumentPosition(feeding) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await userEvent.click(within(feeding).getByRole("button", { name: "Show" }));
    expect(within(feeding).getByRole("list")).toBeVisible();
    expect(within(feeding).getByRole("button", { name: "Hide" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("keeps a list with work left open, finished rows and all", () => {
    view();

    const chores = within(section("Chores"));
    expect(chores.queryByRole("button", { name: "Show" })).toBeNull();
    expect(chores.getByText("Check Rosie")).toBeVisible();
  });

  it("ticks an overdue chore from Needs you, without leaving the page", async () => {
    const late = task(40, { title: "Trim the hedge", dueAt: new Date(NOW.getTime() - 60_000) });
    stored.current = { ...stored.current, tasks: [...(stored.current["tasks"] as Task[]), late] };
    writes.update.mockClear();
    view();

    const needs = within(screen.getByRole("heading", { name: /^Needs you/ }).closest("section")!);
    expect(needs.getByText("Trim the hedge")).toBeInTheDocument();
    expect(needs.queryByRole("link", { name: "Open chores" })).toBeNull();

    await userEvent.click(needs.getByRole("button", { name: "Done: Trim the hedge" }));
    expect(writes.update).toHaveBeenCalledWith(
      late.id,
      expect.objectContaining({ completedBy: ACTOR }),
    );
  });
});

describe("ticking off the egg round on the home screen", () => {
  beforeEach(() => {
    navigation.pushed = [];
  });

  it("opens the egg count, handing back to the home screen", async () => {
    view();

    await userEvent.click(
      within(section("Chores")).getByRole("checkbox", { name: /Collect eggs/ }),
    );

    expect(navigation.pushed).toEqual(["/kiosk/eggs?from=/admin"]);
  });

  it("opens nothing when a finished chore is un-ticked", async () => {
    view();

    await userEvent.click(
      within(section("Chores")).getByRole("checkbox", { name: /Tank covers on/ }),
    );

    expect(navigation.pushed).toEqual([]);
  });
});
