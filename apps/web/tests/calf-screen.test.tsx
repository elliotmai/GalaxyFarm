import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ToastProvider } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";

/**
 * One calf on the program, the one-tap writes on her page: a barn step ticked
 * or unticked (the tick is its own undo, so no toast), and "She is back on the
 * program", which has an Undo that puts back the day she went home.
 */

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
}));

const saved = vi.hoisted(() => ({
  created: [] as Record<string, unknown>[],
  updated: [] as { id: string; patch: Record<string, unknown> }[],
  removed: [] as { id: string; reason: string }[],
  restored: [] as string[],
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (input: Record<string, unknown>) => {
      saved.created.push(input);
      return { ok: true, value: { id: "01ARZ3NDEKTSV4RRFFQ69G5L02", ...input } };
    },
    update: async (id: string, patch: Record<string, unknown>) => {
      saved.updated.push({ id, patch });
      return { ok: true, value: { id, ...patch } };
    },
    remove: async (id: string, reason: string) => {
      saved.removed.push({ id, reason });
      return { ok: true, value: {} };
    },
    restoreRecord: async (id: string) => {
      saved.restored.push(id);
      return { ok: true, value: {} };
    },
  }),
}));

vi.mock("@/app/_components/photo-panel", () => ({ PhotoPanel: () => null }));

const { CalfScreen } = await import("../app/(admin)/admin/glxy/[id]/_components/calf-screen.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const ENROLLMENT = "01ARZ3NDEKTSV4RRFFQ69G5E01" as Ulid;
const ANIMAL = "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid;
const TICK = "01ARZ3NDEKTSV4RRFFQ69G5T01" as Ulid;

const base = {
  propertyId: PROPERTY,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
};

/** Noon today, as the screen writes a tick: the barn day is read off it. */
function noonToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
}

function enrollment(extra: Record<string, unknown> = {}) {
  return {
    ...base,
    id: ENROLLMENT,
    animalId: ANIMAL,
    halterColor: "#1f3a5f",
    startDate: new Date("2026-11-01T12:00:00"),
    packages: [],
    active: true,
    ...extra,
  };
}

const CLOVER = {
  ...base,
  id: ANIMAL,
  species: "cattle",
  name: "Clover",
  sex: "female",
  dobIsEstimate: false,
  status: "active",
  ownership: "own",
  safetyLevel: 1,
  photoKeys: [],
};

/** The screen as the store holds it now: `stored` is read on every render. */
function tree() {
  return (
    <ToastProvider>
      <CalfScreen propertyId={PROPERTY} actorId={ACTOR} enrollmentId={ENROLLMENT} />
    </ToastProvider>
  );
}

/** A show a few days out, so it is still ahead whenever the test runs. */
function showAhead(extra: Record<string, unknown> = {}) {
  const day = noonToday();
  day.setDate(day.getDate() + 10);
  return {
    ...base,
    id: "01ARZ3NDEKTSV4RRFFQ69G5S01",
    enrollmentId: ENROLLMENT,
    showName: "Tulsa State Fair",
    showDate: day,
    requestUsToShow: false,
    ...extra,
  };
}

const FARM = {
  ...base,
  id: PROPERTY,
  name: "Home Place",
  timezone: "America/Chicago",
  state: "TX",
};

function view(record: Record<string, unknown>, logs: readonly unknown[] = []) {
  stored.current = {
    programEnrollments: [record],
    animals: [CLOVER],
    contacts: [],
    trainingLogs: logs,
    showEntries: [],
    cattleProfiles: [],
    weightRecords: [],
  };
  return render(tree());
}

beforeEach(() => {
  saved.created = [];
  saved.updated = [];
  saved.removed = [];
  saved.restored = [];
});

describe("a calf's barn steps", () => {
  it("ticking a step writes it and says nothing, the tick is its own undo", async () => {
    const user = userEvent.setup();
    view(enrollment());

    await user.click(screen.getByRole("button", { name: /Breakfast inside/ }));

    expect(saved.created.at(-1)?.["routineStep"]).toBe("breakfast");
    expect(screen.queryByText(/ticked/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("tapping a ticked step again takes the tick back off", async () => {
    const user = userEvent.setup();
    const tick = {
      ...base,
      id: TICK,
      enrollmentId: ENROLLMENT,
      loggedOn: noonToday(),
      activity: "Breakfast inside",
      milestonesAchieved: [],
      visibleToOwner: false,
      routineStep: "breakfast",
    };
    view(enrollment(), [tick]);

    await user.click(screen.getByRole("button", { name: /Breakfast inside/ }));

    expect(saved.removed).toEqual([{ id: TICK, reason: "Unticked" }]);
    expect(saved.created).toEqual([]);
  });
});

describe("She is back on the program", () => {
  it("Undo puts the day she went home and the active flag back", async () => {
    const user = userEvent.setup();
    const wentHome = new Date("2026-12-01T12:00:00");
    const { rerender } = view(enrollment({ active: false, endedOn: wentHome }));

    await user.click(screen.getByRole("button", { name: "She is back on the program" }));

    expect(saved.updated.at(-1)?.patch).toEqual({ active: true, endedOn: undefined });

    // The store now holds what was just written, as it does on a device.
    stored.current = {
      ...stored.current,
      programEnrollments: [enrollment({ active: true, endedOn: undefined })],
    };
    rerender(tree());
    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(saved.updated.at(-1)).toEqual({
      id: ENROLLMENT,
      patch: { active: false, endedOn: wentHome },
    });
  });

  it("Undo does not write over a later going-home day", async () => {
    const user = userEvent.setup();
    const { rerender } = view(enrollment({ active: false, endedOn: new Date("2026-12-01") }));

    await user.click(screen.getByRole("button", { name: "She is back on the program" }));
    const writes = saved.updated.length;

    // She goes home again after that, on the tenth.
    const wentHomeAgain = new Date("2026-12-10T12:00:00");
    stored.current = {
      ...stored.current,
      programEnrollments: [enrollment({ active: false, endedOn: wentHomeAgain })],
    };
    rerender(tree());
    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(saved.updated.length).toBe(writes);
    expect(screen.getByText("Changed since, not undone")).toBeTruthy();
  });
});

describe("a calf under a drug withdrawal", () => {
  /** A treatment given two days ago that holds her for another 16. */
  function treated() {
    const given = noonToday();
    given.setDate(given.getDate() - 2);
    return {
      ...base,
      id: "01ARZ3NDEKTSV4RRFFQ69G5H01",
      animalId: ANIMAL,
      type: "treatment",
      date: given,
      product: "Draxxin",
      withdrawalDays: 18,
    };
  }

  function viewTreated(health: readonly unknown[]) {
    const rendered = view(enrollment());
    stored.current = { ...stored.current, healthRecords: health };
    rendered.rerender(tree());
    return rendered;
  }

  it("says so on her page, with the drug", () => {
    viewTreated([treated()]);

    expect(screen.getByText(/Under withdrawal until .+ \(Draxxin\)/)).toBeTruthy();
  });

  it("warns, and still lets her go home", async () => {
    const user = userEvent.setup();
    viewTreated([treated()]);

    await user.click(screen.getByRole("button", { name: "She went home" }));
    expect(screen.getByText(/She is under withdrawal until/)).toBeTruthy();
    expect(screen.getByText(/must not be sold for slaughter/)).toBeTruthy();

    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "She went home" }),
    );
    expect(saved.updated.at(-1)?.patch["active"]).toBe(false);
  });

  it("says nothing once the withdrawal has passed, or for another animal", async () => {
    const user = userEvent.setup();
    const old = { ...treated(), date: new Date("2026-01-01T12:00:00") };
    const other = { ...treated(), id: "01ARZ3NDEKTSV4RRFFQ69G5H02", animalId: TICK };
    viewTreated([old, other]);

    expect(screen.queryByText(/Under withdrawal/)).toBeNull();
    await user.click(screen.getByRole("button", { name: "She went home" }));
    expect(screen.queryByText(/under withdrawal/)).toBeNull();
  });
});

describe("a show in another state", () => {
  function viewShows(shows: readonly unknown[], animal: Record<string, unknown> = CLOVER) {
    stored.current = {
      programEnrollments: [enrollment()],
      animals: [animal],
      contacts: [],
      trainingLogs: [],
      showEntries: shows,
      cattleProfiles: [],
      weightRecords: [],
      properties: [FARM],
    };
    return render(tree());
  }

  it("says what she is still short of for the trip, with the way to her papers", () => {
    viewShows([showAhead({ state: "OK" })]);

    expect(screen.getAllByText("Out of state. Still needed for the trip:")[0]).toBeTruthy();
    expect(screen.getAllByText("No official eartag on file")[0]).toBeTruthy();
    expect(screen.getAllByText("No health paper (CVI) on file")[0]).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Open her papers" })[0]?.getAttribute("href")).toBe(
      `/admin/cattle/${ANIMAL}#papers`,
    );
  });

  it("says her papers cover it once they are on file", () => {
    const written = noonToday();
    const runsOut = noonToday();
    runsOut.setDate(runsOut.getDate() + 30);
    viewShows([showAhead({ state: "OK" })], {
      ...CLOVER,
      identifiers: [{ kind: "official_eartag", value: "840003123456789" }],
      papers: [
        {
          id: "01ARZ3NDEKTSV4RRFFQ69G5P01",
          kind: "cvi",
          number: "TX-48211",
          issuedOn: written,
          expiresOn: runsOut,
        },
      ],
    });

    expect(screen.getAllByText("Out of state. Her papers on file cover it.")[0]).toBeTruthy();
    expect(screen.queryByText("Out of state. Still needed for the trip:")).toBeNull();
  });

  it("says nothing for a show at home, one with no state, or one that is over", () => {
    viewShows([
      showAhead({ state: "TX" }),
      showAhead({ id: "01ARZ3NDEKTSV4RRFFQ69G5S02", showName: "County fair" }),
      showAhead({
        id: "01ARZ3NDEKTSV4RRFFQ69G5S03",
        showName: "Last year's fair",
        state: "OK",
        result: "3rd of 11",
      }),
    ]);

    expect(screen.queryByText(/^Out of state/)).toBeNull();
  });

  it("opens a new show in the farm's own state and saves the one that is picked", async () => {
    const user = userEvent.setup();
    viewShows([]);

    await user.click(screen.getAllByRole("button", { name: "Add a show" })[0] as HTMLElement);
    const form = screen.getByRole("dialog");
    expect((within(form).getByLabelText(/^State/) as HTMLSelectElement).value).toBe("TX");

    await user.type(within(form).getByLabelText(/^Show/), "Tulsa State Fair");
    await user.type(within(form).getByLabelText(/^Day/), "2027-10-02");
    await user.selectOptions(within(form).getByLabelText(/^State/), "OK");
    await user.click(within(form).getByRole("button", { name: "Save" }));

    expect(saved.created[0]).toMatchObject({ showName: "Tulsa State Fair", state: "OK" });
  });
});
