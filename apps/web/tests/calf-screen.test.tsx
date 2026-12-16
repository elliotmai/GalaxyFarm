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
  /** The next writes throw, as a local store that is not ready does. */
  throws: false,
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (input: Record<string, unknown>) => {
      saved.created.push(input);
      return { ok: true, value: { id: "01ARZ3NDEKTSV4RRFFQ69G5L02", ...input } };
    },
    update: async (id: string, patch: Record<string, unknown>) => {
      if (saved.throws) throw new Error("The local store is not ready yet");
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
  saved.throws = false;
});

describe("a calf's barn steps", () => {
  it("ticking a step writes it and says so, and Undo takes that tick off (SHOW-R16)", async () => {
    const user = userEvent.setup();
    view(enrollment());

    await user.click(screen.getByRole("button", { name: /Breakfast inside/ }));

    expect(saved.created.at(-1)?.["routineStep"]).toBe("breakfast");
    expect(await screen.findByText("Breakfast inside: done")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Undo" }));
    // The tick the tap made, by the id the store gave it.
    expect(saved.removed).toEqual([{ id: "01ARZ3NDEKTSV4RRFFQ69G5L02", reason: "Unticked" }]);
  });

  it("keeps one toast for a run of ticks", async () => {
    const user = userEvent.setup();
    view(enrollment());

    const steps = screen.getAllByRole("button", { pressed: false });
    await user.click(steps[0] as HTMLElement);
    await user.click(steps[1] as HTMLElement);

    expect(await screen.findAllByRole("button", { name: "Undo" })).toHaveLength(1);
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

    // And Undo puts that same tick back, with the time it was made.
    expect(await screen.findByText("Breakfast inside: not done")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(saved.restored).toEqual([TICK]);
  });

  it("a note saved says so, and Undo takes the note off", async () => {
    const user = userEvent.setup();
    view(enrollment());

    await user.click(screen.getAllByRole("button", { name: "Add a note" })[0] as HTMLElement);
    const form = screen.getByRole("dialog");
    await user.type(within(form).getByLabelText(/^What was worked on/), "Leading at the walk");
    await user.click(within(form).getByRole("button", { name: "Save note" }));

    expect(await screen.findByText("Note saved")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(saved.removed).toEqual([{ id: "01ARZ3NDEKTSV4RRFFQ69G5L02", reason: "Undone" }]);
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

    await user.click(screen.getByRole("button", { name: "Take her off the string" }));
    expect(screen.getByText(/She is under withdrawal until/)).toBeTruthy();
    expect(screen.getByText(/must not be sold for slaughter/)).toBeTruthy();

    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Take her off the string" }),
    );
    expect(saved.updated.at(-1)?.patch["active"]).toBe(false);
  });

  it("says nothing once the withdrawal has passed, or for another animal", async () => {
    const user = userEvent.setup();
    const old = { ...treated(), date: new Date("2026-01-01T12:00:00") };
    const other = { ...treated(), id: "01ARZ3NDEKTSV4RRFFQ69G5H02", animalId: TICK };
    viewTreated([old, other]);

    expect(screen.queryByText(/Under withdrawal/)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Take her off the string" }));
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

    // Added in one tap of Save, so it is taken back in one (SHOW-R19).
    expect(await screen.findByText("Show added")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(saved.removed).toEqual([{ id: "01ARZ3NDEKTSV4RRFFQ69G5L02", reason: "Undone" }]);
  });
});

/**
 * A calf leaving the program (SHOW-R12; build step 3): she went home, or a
 * customer's calf was sold. A sale keeps its price, buyer, last weight and
 * the withdrawal she was sold under, and the bill stops on the day she left.
 */
describe("a calf leaving the program", () => {
  const OWNER = "01ARZ3NDEKTSV4RRFFQ69G5C01" as Ulid;
  const PAT = { ...base, id: OWNER, name: "Pat Rowe", tags: ["customer"], phones: [], emails: [] };
  const COMET = {
    ...CLOVER,
    name: "Comet",
    sex: "male",
    status: "boarding",
    ownership: "client",
    ownerId: OWNER,
  };

  function daysAgo(days: number): Date {
    const day = noonToday();
    day.setDate(day.getDate() - days);
    return day;
  }

  /** A date as a date input holds it. */
  function inputDay(date: Date): string {
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${date.getFullYear()}-${m}-${d}`;
  }

  function theirs(extra: Record<string, unknown> = {}) {
    return enrollment({
      customerId: OWNER,
      startDate: daysAgo(9),
      dailyFeedRate: { cents: 1000 },
      dailyServiceRate: { cents: 1500 },
      ...extra,
    });
  }

  function viewTheirs(record = theirs(), more: Record<string, readonly unknown[]> = {}) {
    stored.current = {
      programEnrollments: [record],
      animals: [COMET],
      contacts: [PAT],
      trainingLogs: [],
      showEntries: [],
      cattleProfiles: [],
      weightRecords: [],
      ...more,
    };
    return render(tree());
  }

  async function openLeaving(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole("button", { name: "She went home or was sold" }));
    return screen.getByRole("dialog");
  }

  it("records a sale with its price, buyer and last weight, and stops the bill that day", async () => {
    const user = userEvent.setup();
    viewTheirs();
    const form = await openLeaving(user);

    await user.selectOptions(within(form).getByLabelText(/^How she left/), "sold");
    // Ten days, the day she came and today included, at $25 a day.
    expect(within(form).getByText("Final bill: $250.00 for 10 days.")).toBeTruthy();
    await user.type(within(form).getByLabelText(/^Price/), "2,400");
    await user.type(within(form).getByLabelText(/^Buyer/), "Marlow Feed and Grain");
    await user.type(within(form).getByLabelText(/^Final weight/), "1284");
    await user.click(within(form).getByRole("button", { name: "Save the sale" }));

    expect(saved.updated).toHaveLength(1);
    expect(saved.updated[0]).toEqual({
      id: ENROLLMENT,
      patch: {
        active: false,
        endedOn: noonToday(),
        sale: { price: { cents: 240_000 }, buyerName: "Marlow Feed and Grain", weightLb: 1284 },
      },
    });
    expect(screen.getByText("Sold. The bill stops today.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not save a sale with no price, and says what to enter", async () => {
    const user = userEvent.setup();
    viewTheirs();
    const form = await openLeaving(user);

    await user.selectOptions(within(form).getByLabelText(/^How she left/), "sold");
    await user.click(within(form).getByRole("button", { name: "Save the sale" }));

    expect(within(form).getByRole("alert").textContent).toBe(
      "Enter the price she sold for, like 2400.",
    );
    expect(saved.updated).toEqual([]);
  });

  it("does not take half a cent as a price", async () => {
    const user = userEvent.setup();
    viewTheirs();
    const form = await openLeaving(user);

    await user.selectOptions(within(form).getByLabelText(/^How she left/), "sold");
    await user.type(within(form).getByLabelText(/^Price/), "0.004");
    await user.click(within(form).getByRole("button", { name: "Save the sale" }));

    expect(within(form).getByRole("alert").textContent).toBe(
      "Enter the price she sold for, like 2400.",
    );
    expect(saved.updated).toEqual([]);
  });

  it("says so when the write throws, and Save can be tapped again", async () => {
    const user = userEvent.setup();
    viewTheirs();
    const form = await openLeaving(user);

    saved.throws = true;
    await user.click(within(form).getByRole("button", { name: "She went home" }));
    expect(within(form).getByRole("alert").textContent).toBe("That did not save. Try again.");
    expect(saved.updated).toEqual([]);

    saved.throws = false;
    await user.click(within(form).getByRole("button", { name: "She went home" }));
    expect(saved.updated).toHaveLength(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("refuses a weight that is not pounds", async () => {
    const user = userEvent.setup();
    viewTheirs();
    const form = await openLeaving(user);

    await user.selectOptions(within(form).getByLabelText(/^How she left/), "sold");
    await user.type(within(form).getByLabelText(/^Price/), "2400");
    await user.type(within(form).getByLabelText(/^Final weight/), "heavy");
    await user.click(within(form).getByRole("button", { name: "Save the sale" }));

    expect(within(form).getByRole("alert").textContent).toContain("A weight is pounds, like 1250.");
    expect(saved.updated).toEqual([]);
  });

  it("asks why before a sale inside a withdrawal, and keeps the reason on the sale", async () => {
    const user = userEvent.setup();
    const treatment = {
      ...base,
      id: "01ARZ3NDEKTSV4RRFFQ69G5H01",
      animalId: ANIMAL,
      type: "treatment",
      date: daysAgo(2),
      product: "Draxxin",
      withdrawalDays: 18,
    };
    viewTheirs(theirs(), { healthRecords: [treatment] });
    const form = await openLeaving(user);

    await user.selectOptions(within(form).getByLabelText(/^How she left/), "sold");
    await user.type(within(form).getByLabelText(/^Price/), "2400");
    expect(within(form).getByText(/Tell the buyer the day/)).toBeTruthy();
    await user.click(within(form).getByRole("button", { name: "Save the sale" }));

    expect(within(form).getByRole("alert").textContent).toMatch(
      /^She is under withdrawal until .+ \(Draxxin\)\. Say why she is being sold before then\.$/,
    );
    expect(saved.updated).toEqual([]);

    await user.type(
      within(form).getByLabelText(/^Why she is being sold under a withdrawal/),
      "Sold to a breeder, not for slaughter",
    );
    await user.click(within(form).getByRole("button", { name: "Save the sale" }));

    const sale = saved.updated[0]?.patch["sale"] as {
      withdrawal?: { clearsOn: Date; product?: string; reason: string };
    };
    expect(sale.withdrawal?.product).toBe("Draxxin");
    expect(sale.withdrawal?.reason).toBe("Sold to a breeder, not for slaughter");
    // Treated two days ago and held 18 days: she clears 16 days from today.
    const clears = noonToday();
    clears.setDate(clears.getDate() + 16);
    expect(inputDay(sale.withdrawal?.clearsOn as Date)).toBe(inputDay(clears));
  });

  it("judges the withdrawal on the day she was sold, not on today", async () => {
    const user = userEvent.setup();
    // Treated yesterday; she was sold three days ago, before the treatment.
    const treatment = {
      ...base,
      id: "01ARZ3NDEKTSV4RRFFQ69G5H01",
      animalId: ANIMAL,
      type: "treatment",
      date: daysAgo(1),
      product: "Draxxin",
      withdrawalDays: 18,
    };
    viewTheirs(theirs(), { healthRecords: [treatment] });
    const form = await openLeaving(user);

    await user.selectOptions(within(form).getByLabelText(/^How she left/), "sold");
    expect(within(form).getByText(/She is under withdrawal until/)).toBeTruthy();
    const day = within(form).getByLabelText(/^Day she was sold/);
    await user.clear(day);
    await user.type(day, inputDay(daysAgo(3)));
    expect(within(form).queryByText(/She is under withdrawal until/)).toBeNull();
    await user.type(within(form).getByLabelText(/^Price/), "2400");
    await user.click(within(form).getByRole("button", { name: "Save the sale" }));

    expect(saved.updated[0]?.patch).toEqual({
      active: false,
      endedOn: daysAgo(3),
      sale: { price: { cents: 240_000 } },
    });
    expect(screen.getByText(/^Sold\. The bill stops [A-Z][a-z]+ [0-9]+\.$/)).toBeTruthy();
  });

  it("lets a customer's calf go home on a day already past, with no sale", async () => {
    const user = userEvent.setup();
    viewTheirs();
    const form = await openLeaving(user);

    const day = within(form).getByLabelText(/^Day she left/);
    await user.clear(day);
    await user.type(day, inputDay(daysAgo(2)));
    // Eight days: the day she came to the day she left, both counted.
    expect(within(form).getByText("Final bill: $200.00 for 8 days.")).toBeTruthy();
    await user.click(within(form).getByRole("button", { name: "She went home" }));

    expect(saved.updated[0]?.patch).toEqual({ active: false, endedOn: daysAgo(2) });
    expect(screen.getByText(/^Gone home\. The bill stops /)).toBeTruthy();
  });

  it("refuses a day before she came, or one that has not come", async () => {
    const user = userEvent.setup();
    viewTheirs();
    const form = await openLeaving(user);
    const day = within(form).getByLabelText(/^Day she left/);

    await user.clear(day);
    await user.type(day, inputDay(daysAgo(12)));
    await user.click(within(form).getByRole("button", { name: "She went home" }));
    expect(within(form).getByRole("alert").textContent).toMatch(/^That is before the day she came/);

    await user.clear(day);
    await user.type(day, inputDay(daysAgo(-2)));
    await user.click(within(form).getByRole("button", { name: "She went home" }));
    expect(within(form).getByRole("alert").textContent).toBe(
      "That day has not come yet. Pick today or a day before it.",
    );

    await user.clear(day);
    await user.click(within(form).getByRole("button", { name: "She went home" }));
    expect(within(form).getByRole("alert").textContent).toBe("Pick the day she left.");
    expect(saved.updated).toEqual([]);
  });

  it("shows the sale on her page once she is sold, and calls the bill final", () => {
    viewTheirs(
      theirs({
        active: false,
        endedOn: daysAgo(1),
        sale: {
          price: { cents: 240_000 },
          withdrawal: {
            clearsOn: daysAgo(-5),
            product: "Draxxin",
            reason: "Sold to a breeder, not for slaughter",
          },
        },
      }),
    );

    expect(screen.getAllByText(/^Sold [A-Z][a-z]+ [0-9]+$/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/^Went home/)).toBeNull();
    expect(screen.getByText("$2,400.00")).toBeTruthy();
    expect(screen.getByText("Not recorded")).toBeTruthy();
    expect(screen.getByText("Not weighed")).toBeTruthy();
    expect(
      screen.getByText(
        /^Sold under withdrawal until .+ \(Draxxin\)\. Sold to a breeder, not for slaughter$/,
      ),
    ).toBeTruthy();
    expect(screen.getByText("Final bill")).toBeTruthy();
    expect(screen.queryByText("So far")).toBeNull();
  });

  it("says she was clear when she was sold clear", () => {
    viewTheirs(
      theirs({
        active: false,
        endedOn: daysAgo(1),
        sale: { price: { cents: 185_050 }, buyerName: "Marlow Feed and Grain", weightLb: 1284 },
      }),
    );

    expect(screen.getByText("$1,850.50")).toBeTruthy();
    expect(screen.getByText("Marlow Feed and Grain")).toBeTruthy();
    expect(screen.getByText("1,284 lb")).toBeTruthy();
    expect(screen.getByText("Clear on the sale day")).toBeTruthy();
  });

  it("putting her back on the program takes the sale off, and Undo puts it back", async () => {
    const user = userEvent.setup();
    const sale = { price: { cents: 240_000 } };
    const soldOn = daysAgo(1);
    const { rerender } = viewTheirs(theirs({ active: false, endedOn: soldOn, sale }));

    await user.click(screen.getByRole("button", { name: "She is back on the program" }));
    const cleared = saved.updated.at(-1)?.patch ?? {};
    expect(cleared["active"]).toBe(true);
    expect("sale" in cleared && cleared["sale"] === undefined).toBe(true);
    expect("endedOn" in cleared && cleared["endedOn"] === undefined).toBe(true);

    stored.current = { ...stored.current, programEnrollments: [theirs()] };
    rerender(tree());
    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(saved.updated.at(-1)).toEqual({
      id: ENROLLMENT,
      patch: { active: false, endedOn: soldOn, sale },
    });
  });

  it("offers no sale for one of ours, and points to the Sales screen", async () => {
    const user = userEvent.setup();
    view(enrollment());

    await user.click(screen.getByRole("button", { name: "Take her off the string" }));
    const form = screen.getByRole("dialog");

    expect(within(form).queryByLabelText(/^How she left/)).toBeNull();
    expect(within(form).queryByLabelText(/^Price/)).toBeNull();
    expect(within(form).getByRole("link", { name: "Sales screen" }).getAttribute("href")).toBe(
      "/admin/cattle/sales",
    );
    expect(within(form).queryByText(/^Final bill/)).toBeNull();
  });

  it("says when one of ours was sold on the Sales screen and is still on the program", async () => {
    const user = userEvent.setup();
    stored.current = {
      programEnrollments: [enrollment()],
      animals: [{ ...CLOVER, status: "sold" }],
      contacts: [],
      trainingLogs: [],
      showEntries: [],
      cattleProfiles: [],
      weightRecords: [],
    };
    render(tree());

    expect(screen.getByText("Her herd record says she was sold")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Take her off the string" }));
    const form = screen.getByRole("dialog");

    // She is sold already, so the form does not send anyone to the Sales
    // screen or call it going home.
    expect(within(form).queryByRole("link", { name: "Sales screen" })).toBeNull();
    expect(within(form).queryByRole("button", { name: "She went home" })).toBeNull();
    await user.click(within(form).getByRole("button", { name: "Take her off the string" }));

    expect(saved.updated).toEqual([
      { id: ENROLLMENT, patch: { active: false, endedOn: noonToday() } },
    ]);
    expect(screen.getByText("Off the string")).toBeTruthy();
  });

  it("does not say one of ours went home once she is sold and off the program", () => {
    stored.current = {
      programEnrollments: [enrollment({ active: false, endedOn: daysAgo(2) })],
      animals: [{ ...CLOVER, status: "sold" }],
      contacts: [],
      trainingLogs: [],
      showEntries: [],
      cattleProfiles: [],
      weightRecords: [],
    };
    render(tree());

    expect(screen.getAllByText(/^Off the program [A-Z][a-z]+ [0-9]+$/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/^Went home /)).toBeNull();
  });

  it("says nothing of the kind for a calf of ours that is not sold", () => {
    view(enrollment());

    expect(screen.queryByText("Her herd record says she was sold")).toBeNull();
  });
});
