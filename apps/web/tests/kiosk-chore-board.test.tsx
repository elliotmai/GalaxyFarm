import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Task, Ulid, Zone } from "@galaxy-farm/core";

/**
 * The kiosk chore board (spec §4.4, §5.1, §5.10).
 *
 * Today's Chores and Housesitter Mode render the same day through the same
 * component, and the thing worth pinning down is the shape it renders in: a
 * day laid out as parts of the day, each chore one big tick row rather than a
 * card and a button, finished rows saying who and when, and a finished day
 * collapsing to one green line instead of a wall of struck-through rows.
 *
 * The tick is asserted the way a gloved hand meets it: the row moves on the
 * tap, before the server action has answered. That is the whole reason the
 * board keeps its own overrides, and a regression to "wait for the round
 * trip" would leave every assertion below passing except this one.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const NOW = new Date(2026, 10, 12, 9, 0);

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));
/** Resolved by hand, so the gap between the tap and the answer is inspectable. */
const action = vi.hoisted(() => ({
  calls: [] as unknown[],
  resolve: undefined as ((result: { ok: boolean; error?: string }) => void) | undefined,
}));

const navigation = vi.hoisted(() => ({ pushed: [] as string[] }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: (href: string) => navigation.pushed.push(href) }),
  usePathname: () => "/kiosk/chores",
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
  useRecord: () => ({ record: undefined, loading: false }),
}));

vi.mock("@/app/_components/sync-provider", () => ({
  useSyncEngine: () => ({ store: {}, syncNow: async () => {}, retryStuck: async () => {} }),
}));

vi.mock("@/app/(kiosk)/kiosk/_actions", () => ({
  setKioskChoreDone: (input: unknown) => {
    action.calls.push(input);
    return new Promise((resolve) => {
      action.resolve = resolve as (result: { ok: boolean; error?: string }) => void;
    });
  },
}));

const { ToastProvider } = await import("@galaxy-farm/ui");
const { act } = await import("@testing-library/react");
const { ChoresBoardScreen } = await import("../app/(kiosk)/kiosk/chores/chores-board-screen.js");

const base = {
  propertyId: PROPERTY,
  createdAt: new Date(2026, 0, 1),
  updatedAt: new Date(2026, 0, 1),
};

const NORTH = { ...base, id: "01ARZ3NDEKTSV4RRFFQ69G5Z01" as Ulid, name: "North pasture" } as Zone;
const ANDROMEDA = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid,
  species: "cattle",
  name: "Andromeda",
} as Animal;

/** Due at eight, so it is already late at nine. */
const ICE = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5T01" as Ulid,
  title: "Break ice on the north tank",
  dueAt: new Date(2026, 10, 12, 8, 0),
  zoneId: NORTH.id,
} as Task;

/** Evening, and long enough to need the expander. */
const RINSE = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5T02" as Ulid,
  title: "Rinse and blow out",
  detail: "Warm water only, then the blower on cool until she is dry to the skin.",
  dueAt: new Date(2026, 10, 12, 18, 0),
  animalId: ANDROMEDA.id,
} as Task;

/** Who ticked the hens off — a person, as the server names them. */
const SAM = "01ARZ3NDEKTSV4RRFFQ69G5U01" as Ulid;

const SCRATCH = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5T03" as Ulid,
  title: "Scratch grain to the hens",
  dueAt: new Date(2026, 10, 12, 8, 30),
  completedAt: new Date(2026, 10, 12, 8, 40),
  completedBy: SAM,
} as Task;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(NOW);

  action.calls = [];
  action.resolve = undefined;
  navigation.pushed = [];
  stored.current = { tasks: [ICE, RINSE, SCRATCH], zones: [NORTH], animals: [ANDROMEDA] };
});

function view(names?: Promise<Readonly<Record<string, string>>>) {
  return render(
    <ToastProvider>
      <ChoresBoardScreen propertyId={PROPERTY} names={names} />
    </ToastProvider>,
  );
}

/** The egg round, under the name this farm gave it. */
const EGGS = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5T04" as Ulid,
  title: "Collect chicken eggs",
  dueAt: new Date(2026, 10, 12, 10, 0),
} as Task;

/** The section column with this heading, as a query scope. */
function section(label: string) {
  const heading = screen.getByRole("heading", { name: label });
  return within(heading.closest("section") as HTMLElement);
}

describe("Today's Chores on a kiosk", () => {
  it("lays the day out as parts of the day, not one long list", () => {
    view();

    expect(screen.getByRole("heading", { name: "Morning" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Evening" })).toBeInTheDocument();

    // Each part says what is left in it, so a glance across the columns is
    // the whole day without reading a single row.
    expect(section("Morning").getByText("1 to do")).toBeInTheDocument();
    expect(section("Evening").getByText("1 to do")).toBeInTheDocument();
  });

  it("gives the board a way back to the boards, like every other board", () => {
    view();

    expect(screen.getByRole("link", { name: "All boards" })).toHaveAttribute("href", "/kiosk");
  });

  it("gives each chore one row rather than a card and a full-width button", () => {
    view();

    // The row is the button. A separate "Done" beneath a card is what this
    // board replaced, and its absence is the compaction.
    expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();

    const row = screen.getByRole("button", { name: /Break ice on the north tank/ });
    expect(row).toHaveAttribute("aria-pressed", "false");
    // Where it happens rides the row itself.
    expect(row).toHaveTextContent("North pasture");
    // And so does being late — due at eight, read at nine.
    expect(row).toHaveTextContent("Late");
  });

  it("names the animal a chore is about, not just the pen it stands in", () => {
    view();

    expect(screen.getByRole("button", { name: /Rinse and blow out/ })).toHaveTextContent(
      "Andromeda",
    );
  });

  it("counts the day in one line instead of spending a row on a meter", () => {
    view();

    expect(screen.getByText("2 to go")).toBeInTheDocument();
    expect(screen.getByText(/1 of 3 done/)).toBeInTheDocument();
    expect(screen.getByText(/1 late/)).toBeInTheDocument();
  });

  it("folds finished chores away until somebody asks for them", async () => {
    view();

    // What is left is what is on screen; the ticked one is a count, not a row.
    expect(screen.queryByRole("button", { name: /Scratch grain/ })).not.toBeInTheDocument();
    expect(section("Morning").getByText("1 finished")).toBeInTheDocument();

    await userEvent.click(section("Morning").getByRole("button", { name: /1 finished/ }));

    expect(screen.getByRole("button", { name: /Scratch grain/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
  it("moves the row on the tap rather than after the round trip", async () => {
    view();

    const row = screen.getByRole("button", { name: /Break ice on the north tank/ });
    const column = within(row.closest("section") as HTMLElement);
    await userEvent.click(row);

    // Ticked here, with the server action still unanswered: the row has
    // already folded into its section's finished count, and shows as done there.
    expect(action.resolve).toBeDefined();
    expect(
      screen.queryByRole("button", { name: /Break ice on the north tank/ }),
    ).not.toBeInTheDocument();
    await userEvent.click(column.getByRole("button", { name: /finished/ }));
    expect(screen.getByRole("button", { name: /Break ice on the north tank/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(action.calls).toEqual([
      { taskId: ICE.id, day: new Date(2026, 10, 12, 12, 0, 0).toISOString(), done: true },
    ]);
  });

  it("puts the tick back when the farm refuses the write", async () => {
    view();

    const row = screen.getByRole("button", { name: /Break ice on the north tank/ });
    await userEvent.click(row);
    // Ticked at once: folded away out of the open list.
    expect(
      screen.queryByRole("button", { name: /Break ice on the north tank/ }),
    ).not.toBeInTheDocument();

    action.resolve?.({ ok: false, error: "This screen has been unpaired." });

    expect(await screen.findByText("This screen has been unpaired.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Break ice on the north tank/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("opens a long instruction without counting that as doing it", async () => {
    view();

    await userEvent.click(screen.getByRole("button", { name: "Show the whole detail" }));

    expect(screen.getByText(/Warm water only/)).toBeInTheDocument();
    // Reading is not ticking: nothing was written, and the row is still open.
    expect(action.calls).toEqual([]);
    expect(screen.getByRole("button", { name: /Rinse and blow out/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("says who ticked a finished chore, once the server has named them", async () => {
    const names = Promise.resolve({ [SAM]: "Sam" });
    await act(async () => {
      view(names);
      await names;
    });
    // Finished work is folded into its part of the day; open it to read it.
    await userEvent.click(section("Morning").getByRole("button", { name: /1 finished/ }));

    // The row mounts on the unfold, so its name settles a tick later.
    const row = screen.getByRole("button", { name: /Scratch grain to the hens/ });
    expect(row).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(row).toHaveTextContent(/Done by Sam · 8:40/));
  });

  it("still says when a chore was done while the names are unavailable", async () => {
    view();
    await userEvent.click(section("Morning").getByRole("button", { name: /1 finished/ }));

    expect(screen.getByRole("button", { name: /Scratch grain to the hens/ })).toHaveTextContent(
      /Done · 8:40/,
    );
  });

  it("folds a finished day to one green line, with the record a tap away", async () => {
    stored.current = {
      tasks: [{ ...ICE, completedAt: new Date(2026, 10, 12, 8, 50) }, SCRATCH],
      zones: [NORTH],
      animals: [ANDROMEDA],
    };
    view();

    expect(screen.getByText("All done")).toBeInTheDocument();
    // Status by exception: nothing left means no rows in the way of the news.
    expect(screen.queryByRole("button", { name: /Break ice/ })).not.toBeInTheDocument();

    // Who did what is still there for whoever wants it.
    await userEvent.click(section("Morning").getByRole("button", { name: /2 finished/ }));
    expect(screen.getByRole("button", { name: /Break ice/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});

describe("ticking off the egg round", () => {
  it("opens Egg Quick-Entry once the farm has the tick, with the way back", async () => {
    stored.current = { ...stored.current, tasks: [ICE, EGGS] };
    view();

    await userEvent.click(screen.getByRole("button", { name: /Collect chicken eggs/ }));
    // Not before the answer: a refused tick must leave you on the board.
    expect(navigation.pushed).toEqual([]);

    await act(async () => action.resolve?.({ ok: true }));
    expect(navigation.pushed).toEqual(["/kiosk/eggs?from=/kiosk/chores"]);
  });

  it("stays on the board when the farm refuses the tick", async () => {
    stored.current = { ...stored.current, tasks: [EGGS] };
    view();

    await userEvent.click(screen.getByRole("button", { name: /Collect chicken eggs/ }));
    await act(async () => action.resolve?.({ ok: false, error: "This screen has been unpaired." }));

    expect(navigation.pushed).toEqual([]);
  });

  it("opens nothing for any other chore", async () => {
    view();

    await userEvent.click(screen.getByRole("button", { name: /Break ice/ }));
    await act(async () => action.resolve?.({ ok: true }));

    expect(navigation.pushed).toEqual([]);
  });
});

describe("feeding on the board", () => {
  const plan = (n: number, name: string, zoneId?: Ulid) =>
    ({
      ...base,
      id: `01ARZ3NDEKTSV4RRFFQ69G5P0${n}` as Ulid,
      name,
      species: "cattle",
      animalIds: [],
      flockIds: [],
      portion: "each",
      ...(zoneId === undefined ? { placeLabel: "Barn" } : { placeZoneId: zoneId }),
      lines: [
        {
          feedTypeId: "01ARZ3NDEKTSV4RRFFQ69G5F01",
          amount: { amount: 5, unit: "lb" },
          frequency: "once_daily",
          timeOfDay: "morning",
        },
      ],
      active: true,
    }) as unknown;
  const CUBES = { ...base, id: "01ARZ3NDEKTSV4RRFFQ69G5F01", name: "Range cubes", active: true };

  beforeEach(() => {
    stored.current = {
      ...stored.current,
      tasks: [],
      feedingPlans: [plan(1, "Cows", NORTH.id), plan(2, "Show heifers")],
      feedTypes: [CUBES],
    };
  });

  it("shows one feeding per part of the day, and opens it to the pens and amounts", async () => {
    view();

    const morning = section("Morning");
    expect(morning.getByRole("button", { name: /Morning cattle feeding/ })).toBeInTheDocument();
    expect(morning.queryByRole("button", { name: /Morning feed · Cows/ })).toBeNull();

    await userEvent.click(morning.getByRole("button", { name: "Show the pens and amounts" }));
    expect(morning.getByText("Cows")).toBeInTheDocument();
    expect(morning.getByText("Show heifers")).toBeInTheDocument();
    expect(morning.getAllByText(/5 lb Range cubes/, { selector: "span.block" })).toHaveLength(2);
    expect(morning.getByRole("link", { name: /Feed room/ })).toHaveAttribute(
      "href",
      "/kiosk/feed-room",
    );
    // Looking is not feeding.
    expect(action.calls).toEqual([]);
  });

  it("keeps the dog's feeding as a chore of its own, amounts on the row", () => {
    const halsey = {
      ...(plan(3, "Halsey") as Record<string, unknown>),
      species: "dog",
      placeLabel: "Back porch",
    };
    stored.current = {
      ...stored.current,
      feedingPlans: [...(stored.current["feedingPlans"] ?? []), halsey],
    };
    view();

    const morning = section("Morning");
    expect(morning.getByRole("button", { name: /Morning cattle feeding/ })).toBeInTheDocument();
    expect(morning.getByRole("button", { name: /Morning feed · Halsey/ })).toHaveTextContent(
      /5 lb Range cubes/,
    );
  });

  it("ticks every pen in the round, each under its own trip id", async () => {
    view();

    await userEvent.click(screen.getByRole("button", { name: /Morning cattle feeding/ }));
    await act(async () => action.resolve?.({ ok: true }));
    await act(async () => action.resolve?.({ ok: true }));

    expect(action.calls).toHaveLength(2);
    expect(
      (action.calls as { sourceKey?: string; done: boolean }[]).map((call) => [
        call.sourceKey?.replace(/:\d{4}-\d{2}-\d{2}$/, ""),
        call.done,
      ]),
    ).toEqual([
      [`feeding:zone:${NORTH.id}:morning`, true],
      ["feeding:place:barn:morning", true],
    ]);
  });
});

describe("taking a tick back (AI-R30)", () => {
  /** The farm's answer to the write in flight, with the row it wrote. */
  const answer = (id: string) =>
    act(async () =>
      (action.resolve as ((result: { ok: boolean; id?: string }) => void) | undefined)?.({
        ok: true,
        id,
      }),
    );
  const day = new Date(2026, 10, 12, 12, 0, 0).toISOString();

  it("says what was ticked, with Undo, and Undo un-ticks that row", async () => {
    view();

    await userEvent.click(screen.getByRole("button", { name: /Break ice on the north tank/ }));
    await answer(ICE.id);
    expect(await screen.findByText("Break ice on the north tank: done")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(action.calls.at(-1)).toEqual({ taskId: ICE.id, day, done: false });
    await answer(ICE.id);

    // It says so, and offers nothing further: the row is there to tap.
    expect(await screen.findByText("Taken back")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(screen.getByRole("button", { name: /Break ice on the north tank/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("keeps one toast however many chores are ticked", async () => {
    view();

    await userEvent.click(screen.getByRole("button", { name: /Break ice on the north tank/ }));
    await answer(ICE.id);
    await userEvent.click(screen.getByRole("button", { name: /Rinse and blow out/ }));
    await answer(RINSE.id);

    expect(await screen.findByText("Rinse and blow out: done")).toBeInTheDocument();
    expect(screen.queryByText("Break ice on the north tank: done")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Undo" })).toHaveLength(1);
  });

  it("says nothing when the egg screen takes over", async () => {
    stored.current = { ...stored.current, tasks: [ICE, EGGS] };
    view();

    await userEvent.click(screen.getByRole("button", { name: /Collect chicken eggs/ }));
    await answer(EGGS.id);

    expect(navigation.pushed).toEqual(["/kiosk/eggs?from=/kiosk/chores"]);
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("takes a feeding round back by the rows the tap wrote, and no others", async () => {
    const plan = (n: number, name: string, zoneId?: Ulid) =>
      ({
        ...base,
        id: `01ARZ3NDEKTSV4RRFFQ69G5P0${n}` as Ulid,
        name,
        species: "cattle",
        animalIds: [],
        flockIds: [],
        portion: "each",
        ...(zoneId === undefined ? { placeLabel: "Barn" } : { placeZoneId: zoneId }),
        lines: [
          {
            feedTypeId: "01ARZ3NDEKTSV4RRFFQ69G5F01",
            amount: { amount: 5, unit: "lb" },
            frequency: "once_daily",
            timeOfDay: "morning",
          },
        ],
        active: true,
      }) as unknown;
    stored.current = {
      ...stored.current,
      tasks: [],
      feedingPlans: [plan(1, "Cows", NORTH.id), plan(2, "Show heifers")],
      feedTypes: [{ ...base, id: "01ARZ3NDEKTSV4RRFFQ69G5F01", name: "Range cubes", active: true }],
    };
    view();

    await userEvent.click(screen.getByRole("button", { name: /Morning cattle feeding/ }));
    await answer("01ARZ3NDEKTSV4RRFFQ69G5W01");
    await answer("01ARZ3NDEKTSV4RRFFQ69G5W02");
    expect(await screen.findByText("Morning cattle feeding: done")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    await answer("01ARZ3NDEKTSV4RRFFQ69G5W01");
    await answer("01ARZ3NDEKTSV4RRFFQ69G5W02");

    expect(action.calls.slice(2)).toEqual([
      { taskId: "01ARZ3NDEKTSV4RRFFQ69G5W01", day, done: false },
      { taskId: "01ARZ3NDEKTSV4RRFFQ69G5W02", day, done: false },
    ]);
  });
});
