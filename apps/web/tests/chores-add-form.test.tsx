import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { endOfDay, startOfDay, type ChoreEntry, type Task, type Ulid } from "@galaxy-farm/core";

/**
 * The one Add chore form (audit B21), the Repeating tab's name, the link from
 * Today to a chore on the Chores page, and Today's tick that is its own
 * target. Made-up people and animals only.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const ROBIN = "01ARZ3NDEKTSV4RRFFQ69G5FU2" as Ulid;
const HOOVES = "01ARZ3NDEKTSV4RRFFQ69G5FT1" as Ulid;

const stored = vi.hoisted(() => ({
  current: {} as Record<string, readonly unknown[]>,
}));

const made = vi.hoisted(() => ({
  current: {} as Record<string, unknown[]>,
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
  useRecord: () => ({ record: undefined, loading: false }),
  useStoresReady: () => true,
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: (store: string) => ({
    create: async (fields: unknown) => {
      (made.current[store] ??= []).push(fields);
      return { ok: true, value: {} };
    },
    update: async (id: string, fields: unknown) => {
      (made.current[`${store}:update`] ??= []).push({ id, fields });
      return { ok: true, value: {} };
    },
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

vi.mock("@/lib/use-weather-chores", () => ({
  useWeatherChores: () => ({ derived: [], weather: undefined, arrives: undefined }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/chores",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => {} }),
}));

const { ToastProvider, ConfirmProvider } = await import("@galaxy-farm/ui");
const { AddChoreModal } = await import("../app/(admin)/admin/chores/_components/day-sheet.js");
const { ChoresScreen } = await import("../app/(admin)/admin/chores/_components/chores-screen.js");
const { JobList } = await import("../app/(admin)/admin/_components/chores-card.js");

function providers(children: ReactNode) {
  return (
    <ToastProvider>
      <ConfirmProvider>{children}</ConfirmProvider>
    </ToastProvider>
  );
}

function renderAdd(people?: readonly { id: Ulid; name: string }[]) {
  const onClose = vi.fn();
  render(
    providers(
      <AddChoreModal
        propertyId={PROPERTY}
        actorId={ACTOR}
        zones={[]}
        animals={[]}
        {...(people === undefined ? {} : { people })}
        onClose={onClose}
      />,
    ),
  );
  return { onClose };
}

beforeEach(() => {
  stored.current = {};
  made.current = {};
  window.location.hash = "";
});

describe("the one Add chore form", () => {
  it("adds a one-off for a typed day and a person, due at the end of that day", async () => {
    const user = userEvent.setup();
    const { onClose } = renderAdd([{ id: ROBIN, name: "Robin" }]);

    await user.type(screen.getByLabelText(/What needs doing/), "Trim hooves");
    await user.selectOptions(screen.getByLabelText("When"), "date");
    fireEvent.change(screen.getByLabelText(/Which day/), { target: { value: "2026-12-15" } });
    await user.selectOptions(screen.getByLabelText("Who"), ROBIN);
    await user.click(screen.getByRole("button", { name: "Add chore" }));

    const [task] = made.current["tasks"] as Omit<Task, "id">[];
    expect(task).toMatchObject({ title: "Trim hooves", assignedTo: ROBIN });
    // The end of the 15th, not midday: the late-chore logic reads hour 23 as
    // "any time that day".
    expect(task?.dueAt.getFullYear()).toBe(2026);
    expect(task?.dueAt.getMonth()).toBe(11);
    expect(task?.dueAt.getDate()).toBe(15);
    expect(task?.dueAt.getHours()).toBe(23);
    expect(made.current["choreTemplates"]).toBeUndefined();
    expect(onClose).toHaveBeenCalled();
  });

  it("adds a repeat as a chore template for the weekday of the day chosen, with no person", async () => {
    const user = userEvent.setup();
    renderAdd([{ id: ROBIN, name: "Robin" }]);

    await user.type(screen.getByLabelText(/What needs doing/), "Trim hooves");
    await user.selectOptions(screen.getByLabelText("When"), "date");
    fireEvent.change(screen.getByLabelText(/Which day/), { target: { value: "2026-12-15" } });
    await user.selectOptions(screen.getByLabelText("Repeats"), "weekly");

    // Says the rule before it is saved, and why Who is off.
    expect(screen.getByText(/Every Tuesday/)).toBeInTheDocument();
    const who = screen.getByLabelText("Who");
    expect(who).toBeDisabled();
    expect(who).toHaveAccessibleDescription("A repeating chore cannot name a person yet.");

    await user.click(screen.getByRole("button", { name: "Add chore" }));

    expect(made.current["choreTemplates"]).toEqual([
      expect.objectContaining({
        title: "Trim hooves",
        recurrence: "weekly",
        recurrenceDays: [2],
        active: true,
      }),
    ]);
    expect(made.current["tasks"]).toBeUndefined();
  });

  it("makes a daily repeat with no days", async () => {
    const user = userEvent.setup();
    renderAdd();

    await user.type(screen.getByLabelText(/What needs doing/), "Check the water");
    await user.selectOptions(screen.getByLabelText("Repeats"), "daily");
    await user.click(screen.getByRole("button", { name: "Add chore" }));

    expect(made.current["choreTemplates"]).toEqual([
      expect.objectContaining({
        title: "Check the water",
        recurrence: "daily",
        recurrenceDays: [],
      }),
    ]);
  });

  it("makes a monthly repeat on the day of the month picked", async () => {
    const user = userEvent.setup();
    renderAdd();

    await user.type(screen.getByLabelText(/What needs doing/), "Rake the yard");
    await user.selectOptions(screen.getByLabelText("Repeats"), "monthly");
    await user.selectOptions(screen.getByLabelText("When"), "date");
    fireEvent.change(screen.getByLabelText(/Which day/), { target: { value: "2026-12-15" } });
    await user.click(screen.getByRole("button", { name: "Add chore" }));

    expect(made.current["choreTemplates"]).toEqual([
      expect.objectContaining({
        title: "Rake the yard",
        recurrence: "monthly",
        recurrenceDays: [15],
      }),
    ]);
  });

  it("leaves out Who until the page supplies the people", () => {
    renderAdd();
    expect(screen.queryByLabelText("Who")).not.toBeInTheDocument();
  });

  it("says a day is needed when a typed day is empty", async () => {
    const user = userEvent.setup();
    renderAdd();

    await user.type(screen.getByLabelText(/What needs doing/), "Trim hooves");
    await user.selectOptions(screen.getByLabelText("When"), "date");
    fireEvent.change(screen.getByLabelText(/Which day/), { target: { value: "" } });
    await user.click(screen.getByRole("button", { name: "Add chore" }));

    expect(made.current["tasks"]).toBeUndefined();
    expect(screen.getByText("Pick the day it is for.")).toBeInTheDocument();
  });

  it("writes one chore when Add chore is tapped twice before the first save lands", async () => {
    renderAdd();

    await userEvent.type(screen.getByLabelText(/What needs doing/), "Trim hooves");
    const add = screen.getByRole("button", { name: "Add chore" });
    fireEvent.click(add);
    fireEvent.click(add);

    await waitFor(() => expect(made.current["tasks"]).toHaveLength(1));
    expect(made.current["tasks"]).toHaveLength(1);
  });
});

describe("the Chores screen", () => {
  it("names the tab Repeating and keeps its id, so the old link still opens it", async () => {
    stored.current = { tasks: [], choreTemplates: [] };
    render(providers(<ChoresScreen propertyId={PROPERTY} actorId={ACTOR} />));

    expect(await screen.findByRole("tab", { name: "Repeating" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Templates" })).not.toBeInTheDocument();
  });

  it("draws without the people, and offers Who once they land", async () => {
    stored.current = { tasks: [], choreTemplates: [] };
    let land: (people: readonly { id: Ulid; name: string }[]) => void = () => {};
    const people = new Promise<readonly { id: Ulid; name: string }[]>((resolve) => {
      land = resolve;
    });
    render(providers(<ChoresScreen propertyId={PROPERTY} actorId={ACTOR} people={people} />));

    fireEvent.click((await screen.findAllByRole("button", { name: "Add chore" }))[0]!);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByLabelText("Who")).not.toBeInTheDocument();

    await act(async () => land([{ id: ROBIN, name: "Robin" }]));
    expect(await within(dialog).findByLabelText("Who")).toHaveTextContent("Robin");
  });

  it("opens a chore linked from Today, then drops the link so a refresh does not reopen it", async () => {
    const due = endOfDay(startOfDay(new Date()));
    stored.current = {
      tasks: [
        {
          id: HOOVES,
          propertyId: PROPERTY,
          createdAt: due,
          updatedAt: due,
          title: "Trim hooves",
          dueAt: due,
        },
      ],
      choreTemplates: [],
    };
    window.location.hash = `#chore=${encodeURIComponent(HOOVES)}`;

    render(providers(<ChoresScreen propertyId={PROPERTY} actorId={ACTOR} />));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText(/What needs doing/)).toHaveValue("Trim hooves");
    expect(window.location.hash).not.toContain("chore=");
  });
});

describe("Today's chore row", () => {
  function entry(overrides: Partial<ChoreEntry> = {}): ChoreEntry {
    return {
      id: HOOVES,
      title: "Trim hooves",
      dueAt: endOfDay(startOfDay(new Date())),
      completedAt: undefined,
      taskId: HOOVES,
      templateId: undefined,
      zoneId: undefined,
      animalId: undefined,
      carriedOver: false,
      overdue: false,
      ...overrides,
    } as unknown as ChoreEntry;
  }

  function list(row: ChoreEntry, tick = vi.fn(async () => {})) {
    const chores = {
      sheet: [row],
      rounds: new Map(),
      feeding: [],
      chores: [row],
      progress: {},
      busy: undefined,
      tick,
      weather: {},
    };
    render(
      <JobList
        id="today-place"
        title="Barn"
        open={[row]}
        done={[]}
        chores={chores as never}
        where={() => undefined}
        actorId={ACTOR}
      />,
    );
    return tick;
  }

  it("ticks from its own checkbox and links the text to the chore on the Chores page", async () => {
    const user = userEvent.setup();
    const row = entry();
    const tick = list(row);

    const checkbox = screen.getByRole("checkbox", { name: "Trim hooves" });
    await user.click(checkbox);
    expect(tick).toHaveBeenCalledWith(row);

    expect(screen.getByRole("link", { name: /Trim hooves/ })).toHaveAttribute(
      "href",
      `/admin/chores#chore=${HOOVES}`,
    );
  });

  it("toggles with Space when the tick has focus", async () => {
    const user = userEvent.setup();
    const tick = list(entry());

    screen.getByRole("checkbox", { name: "Trim hooves" }).focus();
    await user.keyboard(" ");
    expect(tick).toHaveBeenCalledTimes(1);
  });

  it("keeps the ticked chore under the cursor, so Space twice ticks and unticks it (audit J6)", async () => {
    const user = userEvent.setup();
    const before = entry({ id: "a", taskId: "a", title: "Check water" } as Partial<ChoreEntry>);
    const hooves = entry();
    const after = entry({ id: "c", taskId: "c", title: "Fill hay" } as Partial<ChoreEntry>);

    // The page's own data, in small: a tick moves the chore between open and done.
    function Page() {
      const [doneIds, setDoneIds] = useState<readonly string[]>([]);
      const rows = [before, hooves, after].map((row) =>
        doneIds.includes(row.id) ? ({ ...row, completedAt: new Date() } as ChoreEntry) : row,
      );
      const chores = {
        rounds: new Map(),
        busy: undefined,
        tick: async (row: ChoreEntry) =>
          setDoneIds((ids) =>
            ids.includes(row.id) ? ids.filter((id) => id !== row.id) : [...ids, row.id],
          ),
      };
      return (
        <>
          <JobList
            id="today-place"
            title="Barn"
            open={rows.filter((row) => row.completedAt === undefined)}
            done={rows.filter((row) => row.completedAt !== undefined)}
            chores={chores as never}
            where={() => undefined}
            actorId={ACTOR}
          />
          <button type="button">Elsewhere</button>
        </>
      );
    }
    render(<Page />);

    const box = screen.getByRole("checkbox", { name: "Trim hooves" });
    box.focus();
    await user.keyboard(" ");
    // Done, and still the same box in the same list, with the focus on it.
    expect(screen.getByRole("checkbox", { name: "Trim hooves" })).toBe(box);
    expect(box).toBeChecked();
    expect(box).toHaveFocus();
    expect(screen.getByText("2 left")).toBeInTheDocument();

    await user.keyboard(" ");
    expect(box).not.toBeChecked();
    expect(box).toHaveFocus();

    // The one above is ticked first and held; ticking this one sends that one to
    // the done line, and this one still stands ahead of the chore below it.
    await user.click(screen.getByRole("checkbox", { name: "Check water" }));
    box.focus();
    await user.keyboard(" ");
    expect(box).toBeChecked();
    expect(box).toHaveFocus();
    expect(screen.getByText("1 done")).toBeInTheDocument();
    const hay = screen.getByRole("checkbox", { name: "Fill hay" });
    expect(box.compareDocumentPosition(hay) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Ticked and left: it goes to the folded "done" line.
    await user.click(screen.getByRole("button", { name: "Elsewhere" }));
    expect(screen.getByText("2 done")).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
  });
});
