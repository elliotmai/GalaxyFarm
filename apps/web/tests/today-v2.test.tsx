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
 * The Today screen's jobs (spec §7; look stage K2).
 *
 * The jobs are the barn kiosk's day sheet, under the place each one happens,
 * and each ticked line says who and when — the thing somebody away from the place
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

const COOP = { ...ZONE, ...base(901), name: "Coop", type: "coop" } as Zone;

/** The egg round happens at the coop; everything else in the fixture has no one place. */
const atTheCoop = () => {
  stored.current = {
    ...stored.current,
    zones: [ZONE, COOP],
    choreTemplates: (stored.current["choreTemplates"] as ChoreTemplate[]).map((template) => ({
      ...template,
      zoneId: COOP.id,
    })),
  };
};

describe("the top line", () => {
  it("counts the whole day sheet, the same number the kiosk shows", () => {
    const { container } = view();

    // One morning feeding round (half done), one template chore and three
    // written-down chores; three ticked.
    expect(container.querySelector("[data-done-count]")).toHaveTextContent("3 of 5 done");
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "3");
    expect(screen.getByText("left").closest("p")).toHaveTextContent("2 left");
  });

  it("shows the next seven days, today first and marked as today", () => {
    view();

    const days = within(screen.getByRole("navigation", { name: "The next seven days" }));
    expect(days.getAllByRole("listitem")).toHaveLength(7);
    const today = days.getByRole("link", { name: /^Today/ });
    expect(today).toHaveAttribute("aria-current", "date");
    expect(today).toHaveAttribute("href", "#today-jobs");
  });
});

describe("jobs under the place they happen", () => {
  it("puts a job with a place under that place, and the rest around the farm", () => {
    atTheCoop();
    view();

    const coop = within(section("Coop"));
    expect(coop.getByText("Collect eggs")).toBeInTheDocument();
    expect(coop.queryByText("Morning cattle feeding")).toBeNull();

    const around = within(section("Around the farm"));
    expect(around.getByText("Morning cattle feeding")).toBeInTheDocument();
    expect(around.getByText(/1 of 2 fed · Show calf ration left/)).toBeInTheDocument();
    expect(around.queryByText("Collect eggs")).toBeNull();
    // The round stands for its pens: they are not rows of their own.
    expect(around.queryByText("Senior ration")).toBeNull();
  });

  it("gives a job no clock time to be done by", () => {
    view();

    expect(within(section("Jobs")).queryByText(/\bby \d/)).toBeNull();
  });

  it("opens a round to its pens and amounts without ticking it", async () => {
    view();

    const around = within(section("Around the farm"));
    await userEvent.click(
      around.getByRole("button", { name: "Show Morning cattle feeding pens and amounts" }),
    );

    expect(around.getByText("Senior ration")).toBeInTheDocument();
    expect(around.getByText("Show calf ration")).toBeInTheDocument();
    expect(around.getByLabelText("Fed")).toBeInTheDocument();
    expect(around.getByLabelText("Not fed yet")).toBeInTheDocument();
    expect(around.getByRole("link", { name: /Feed page/ })).toHaveAttribute("href", "/admin/feed");
    expect(around.getByRole("checkbox", { name: /Morning cattle feeding/ })).not.toBeChecked();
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

describe("finished jobs fold into one line", () => {
  /** The morning round finished: every job around the farm done, the eggs still to collect. */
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

  it("keeps the jobs left as rows and the finished ones as one line under them", async () => {
    view();

    const around = section("Around the farm");
    expect(within(around).getByText("Morning cattle feeding")).toBeVisible();
    expect(within(around).getByText("Check Rosie")).not.toBeVisible();

    await userEvent.click(within(around).getByRole("button", { name: /^3 done/ }));
    expect(within(around).getByText("Check Rosie")).toBeVisible();
    expect(within(around).getByRole("button", { name: /^3 done/ })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("folds a finished place to its one line, after the places with work left", () => {
    atTheCoop();
    fed();
    view();

    const around = section("Around the farm");
    expect(within(around).getByRole("button", { name: /^4 done/ })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(within(around).getByText("Morning cattle feeding")).not.toBeVisible();
    // The coop still has the eggs to collect, so it is read first.
    expect(
      section("Coop").compareDocumentPosition(around) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe("what is late", () => {
  it("leads with what was left from yesterday, and ticks it there", async () => {
    const yesterday = new Date(NOW.getTime() - 86_400_000);
    const owed = task(40, { title: "Trim the hedge", dueAt: yesterday });
    stored.current = { ...stored.current, tasks: [...(stored.current["tasks"] as Task[]), owed] };
    writes.update.mockClear();
    view();

    const leftover = section("Left from yesterday");
    expect(within(leftover).getByText("Trim the hedge")).toBeInTheDocument();
    expect(
      within(leftover).getByText(
        `from ${yesterday.toLocaleDateString("en-US", { weekday: "long" })}`,
      ),
    ).toBeInTheDocument();
    // First of the jobs, ahead of every place.
    expect(
      leftover.compareDocumentPosition(section("Around the farm")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // The morning round may be past due too, by the time of day this runs.
    expect(screen.getByText(/^\d+ late$/)).toBeInTheDocument();
    // Once on the page: it is not also a row in Needs you.
    expect(screen.getAllByText("Trim the hedge")).toHaveLength(1);

    await userEvent.click(within(leftover).getByRole("checkbox", { name: "Trim the hedge" }));
    expect(writes.update).toHaveBeenCalledWith(
      owed.id,
      expect.objectContaining({ completedBy: ACTOR }),
    );
  });

  it("says Late in a word on a job that is past due today", () => {
    const late = task(41, { title: "Fix the latch", dueAt: new Date(NOW.getTime() - 60_000) });
    stored.current = { ...stored.current, tasks: [...(stored.current["tasks"] as Task[]), late] };
    view();

    const row = within(section("Around the farm")).getByText("Fix the latch").closest("li")!;
    expect(within(row).getByText("Late")).toBeInTheDocument();
  });
});

describe("what is late, in the lines around the jobs", () => {
  const OUTLINE = [
    { lat: 39.1, lng: -84.5 },
    { lat: 39.1, lng: -84.499 },
    { lat: 39.101, lng: -84.499 },
  ];
  const DRAWN = { ...COOP, boundary: OUTLINE } as Zone;
  const lateJob = (fields: Partial<Task>) =>
    task(42, { title: "Fix the latch", dueAt: new Date(NOW.getTime() - 86_400_000), ...fields });
  const withLate = (fields: Partial<Task>) => {
    stored.current = {
      ...stored.current,
      zones: [ZONE, DRAWN],
      tasks: [...(stored.current["tasks"] as Task[]), lateJob(fields)],
    };
  };

  it("does not say nothing needs you while a job is late", () => {
    withLate({});
    view();

    expect(screen.getByText(/^Nothing else needs you./)).toBeInTheDocument();
    expect(screen.queryByText(/^Nothing needs you./)).not.toBeInTheDocument();
  });

  it("names the place on the plan where a job is late", () => {
    withLate({ zoneId: DRAWN.id });
    const { container } = view();

    expect(screen.getByRole("link", { name: /Late at Coop/ })).toHaveAttribute(
      "href",
      "/admin/farm",
    );
    expect(container.querySelectorAll("[data-mark]")).toHaveLength(1);
  });

  it("does not call the place clear when the late job has no one place", () => {
    withLate({});
    const { container } = view();

    expect(container.querySelector("[data-mark]")).toBeNull();
    expect(screen.queryByText("Nothing late on the place")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open the plan/ })).toBeInTheDocument();
  });
});

describe("the rest of the week, under today", () => {
  it("lists a coming day's event under that day, and the strip goes to it", () => {
    const when = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + 2, 12);
    const key = [
      when.getFullYear(),
      String(when.getMonth() + 1).padStart(2, "0"),
      String(when.getDate()).padStart(2, "0"),
    ].join("-");
    stored.current = {
      ...stored.current,
      calendarEvents: [{ ...base(50), title: "Farrier", at: when, allDay: true }],
    };
    const { container } = view();

    const day = container.querySelector(`#week-${key}`)!;
    expect(within(day as HTMLElement).getByText("Farrier")).toBeInTheDocument();
    // The egg round comes round every day, so it is not listed seven times.
    expect(within(section("This week")).queryByText("Collect eggs")).not.toBeInTheDocument();

    const days = within(screen.getByRole("navigation", { name: "The next seven days" }));
    expect(days.getByRole("link", { name: /1 thing$/ })).toHaveAttribute("href", `#week-${key}`);
    // A quiet day is not a link; its words are still in the cell.
    expect(days.getAllByText("nothing on").length).toBeGreaterThan(0);
  });

  it("says so when the week is empty", () => {
    view();

    expect(screen.getByText("Nothing else is on the calendar this week.")).toBeInTheDocument();
  });
});

describe("ticking off the egg round on the home screen", () => {
  beforeEach(() => {
    navigation.pushed = [];
  });

  it("opens the egg count, handing back to the home screen", async () => {
    view();

    await userEvent.click(
      within(section("Around the farm")).getByRole("checkbox", { name: /Collect eggs/ }),
    );

    expect(navigation.pushed).toEqual(["/kiosk/eggs?from=/admin"]);
  });

  it("opens nothing when a finished chore is un-ticked", async () => {
    view();

    const around = within(section("Around the farm"));
    await userEvent.click(around.getByRole("button", { name: /^3 done/ }));
    await userEvent.click(around.getByRole("checkbox", { name: /Tank covers on/ }));

    expect(navigation.pushed).toEqual([]);
  });
});
