import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, ChoreTemplate, Ulid, ZoneAssignment } from "@galaxy-farm/core";
import type { EggLog, Flock, FlockAdjustment } from "@galaxy-farm/module-poultry";

/**
 * One flock's page (spec §7 `/admin/chickens/flock/[id]`).
 *
 * The cow page's anatomy for a flock: who they are, big buttons, Coming up,
 * a week of eggs, one merged History, photos, and the details behind one
 * disclosure. Pinned here: the eggs button carries the Log's contract for
 * *this* flock and closes back to its page, the other buttons write through
 * the flock screens' own write paths, History merges the headcount log, the
 * egg logs and dated notes newest first, and the address is the flock's name.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const COOP = "01ARZ3NDEKTSV4RRFFQ69G5Z01" as Ulid;
const RUN = "01ARZ3NDEKTSV4RRFFQ69G5Z02" as Ulid;

const stored = vi.hoisted(() => ({
  current: {} as Record<string, readonly unknown[]>,
  writes: [] as { store: string; kind: string; id?: string; value: Record<string, unknown> }[],
  pathname: "/admin/chickens/flock/the-big-coop",
  search: new URLSearchParams(),
  replaced: [] as string[],
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
  useStoresReady: () => true,
  useRecord: () => ({ record: undefined, loading: false }),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: (store: string) => ({
    create: async (input: Record<string, unknown>) => {
      stored.writes.push({ store, kind: "create", value: input });
      return { ok: true, value: { id: "01ARZ3NDEKTSV4RRFFQ69G5NEW", ...input } };
    },
    update: async (id: string, patch: Record<string, unknown>) => {
      stored.writes.push({ store, kind: "update", id, value: patch });
      return { ok: true, value: patch };
    },
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => stored.pathname,
  useSearchParams: () => stored.search,
  useRouter: () => ({
    replace: (to: string) => stored.replaced.push(to),
    push: () => {},
  }),
}));

vi.mock("@/app/_components/photo-panel", () => ({
  PhotoPanel: () => <p>Photos</p>,
}));

vi.mock("@/lib/photos/use-photos", () => ({
  useAttachPhotos: () => ({
    busy: false,
    problem: undefined,
    attach: async () => {},
    clearProblem: () => {},
  }),
}));

const { ToastProvider, ConfirmProvider } = await import("@galaxy-farm/ui");
const { FlockRecordScreen } =
  await import("../app/(admin)/admin/chickens/flock/[id]/_components/flock-record.js");
const { eggTrend } =
  await import("../app/(admin)/admin/chickens/flock/[id]/_components/flock-history.js");
const { LogFlow } = await import("../app/(admin)/admin/log/_components/log-flow.js");
const { logHref } = await import("../app/(admin)/admin/log/_components/log-kinds.js");
const { flockHref, resolveFlockSlug, birdHref } = await import("../lib/flock-slug.js");
const { destinationFor, sectionFor } = await import("../app/(admin)/_components/nav-groups.js");

const FLOCK: Flock = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5F01" as Ulid,
  propertyId: PROPERTY,
  createdAt: new Date("2025-03-01T12:00:00"),
  updatedAt: new Date("2025-03-01T12:00:00"),
  name: "The big coop",
  species: "chicken",
  zoneId: COOP,
  breedMix: "ISA Browns and Easter Eggers",
  openingCount: 18,
  active: true,
  notes: "2026-10-01: Started moulting\nThe one with the red door.",
} as Flock;

const ZONES = [
  { id: COOP, name: "Hen house", type: "coop", indoor: true, active: true },
  { id: RUN, name: "Orchard run", type: "coop", indoor: false, active: true },
];

const LOSS: FlockAdjustment = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid,
  propertyId: PROPERTY,
  createdAt: new Date("2026-10-10"),
  updatedAt: new Date("2026-10-10"),
  flockId: FLOCK.id,
  reason: "predator",
  quantity: 4,
  occurredOn: new Date("2026-10-10T12:00:00"),
  notes: "Fox under the fence",
} as FlockAdjustment;

const BASKET: EggLog = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5E01" as Ulid,
  propertyId: PROPERTY,
  createdAt: new Date("2026-10-20"),
  updatedAt: new Date("2026-10-20"),
  flockId: FLOCK.id,
  collectedOn: new Date("2026-10-20T12:00:00"),
  total: 11,
  breakdown: [],
} as EggLog;

function view(slug = "the-big-coop") {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <FlockRecordScreen slug={slug} propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  stored.current = { flocks: [FLOCK], zones: ZONES };
  stored.writes = [];
  stored.replaced = [];
  stored.pathname = `/admin/chickens/flock/${FLOCK.id}`;
  stored.search = new URLSearchParams();
});

describe("the flock page", () => {
  it("leads with the flock and opens the Log's eggs form on it", () => {
    stored.current = { ...stored.current, flockAdjustments: [LOSS] };
    view();

    expect(screen.getByRole("heading", { level: 1, name: "The big coop" })).toBeTruthy();
    // 18 to start, 4 taken: the count is derived, never typed.
    expect(document.querySelector("[data-animal-story]")?.textContent).toMatch(
      /^14 birds today\. .+, kept since \w+ \d{4}\.$/,
    );
    // The name and the news in one navy block, the count where a cow has her tag.
    const hero = document.querySelector("[data-animal-hero]") as HTMLElement;
    expect(hero.getAttribute("data-theme")).toBe("flying-iron");
    expect(hero.querySelector("[data-animal-news]")?.textContent).toBe("No eggs collected today");

    // Which coop, with Move them beside it.
    const where = document.querySelector("[data-animal-where]") as HTMLElement;
    expect(within(where).getByRole("link", { name: "Hen house" })).toBeTruthy();
    expect(within(where).getByRole("button", { name: "Move them" })).toBeTruthy();

    expect(screen.getByRole("heading", { level: 2, name: "What happened?" })).toBeTruthy();
    const actions = screen.getByRole("navigation", { name: "Log for this flock" });
    const eggs = within(actions).getByRole("link", { name: /Eggs collected/ });
    expect(eggs.getAttribute("href")).toBe(
      `/admin/log?kind=eggs&flock=${FLOCK.id}&from=%2Fadmin%2Fchickens%2Fflock%2F${FLOCK.id}`,
    );
    // Eggs lead, filled in, and nothing else is.
    expect([...actions.querySelectorAll("[data-lead]")]).toEqual([eggs]);
    expect(within(actions).getByRole("button", { name: /Count changed/ })).toBeTruthy();
    expect(within(actions).getByRole("button", { name: /Moved/ })).toBeTruthy();
    expect(within(actions).getByRole("button", { name: /Note/ })).toBeTruthy();
    expect(within(actions).getByLabelText("Photo")).toBeTruthy();
    // Health records belong to animals; a flock has its own medicine list.
    expect(within(actions).queryByText(/Treatment/)).toBeNull();
    expect(within(actions).getByRole("button", { name: /Medicine/ })).toBeTruthy();
  });

  it("merges the headcount log, egg logs and dated notes into one History", () => {
    stored.current = { ...stored.current, flockAdjustments: [LOSS], eggLogs: [BASKET] };
    view();

    const list = screen.getByRole("list", { name: "History for The big coop" });
    const titles = within(list)
      .getAllByRole("listitem")
      .map((item) => item.querySelector(".font-semibold")?.textContent);
    expect(titles).toEqual(["11 eggs collected", "−4 Taken", "Note", "Started with 18 birds"]);
    expect(within(list).getByText("Fox under the fence")).toBeTruthy();
    expect(within(list).getByText("Started moulting")).toBeTruthy();
  });

  it("lists the coop's chores under Coming up, and nothing when there are none", () => {
    view();
    expect(screen.queryByRole("list", { name: "Coming up" })).toBeNull();

    const chore: ChoreTemplate = {
      id: "01ARZ3NDEKTSV4RRFFQ69G5C01" as Ulid,
      propertyId: PROPERTY,
      createdAt: new Date(),
      updatedAt: new Date(),
      title: "Scrub the waterer",
      recurrence: "daily",
      recurrenceDays: [],
      zoneId: COOP,
      active: true,
    } as ChoreTemplate;
    stored.current = { ...stored.current, choreTemplates: [chore] };
    view();
    const coming = screen.getByRole("list", { name: "Coming up" });
    expect(within(coming).getByText("Scrub the waterer")).toBeTruthy();
  });

  it("records a headcount change against this flock from the side panel", async () => {
    const user = userEvent.setup();
    view();

    await user.click(screen.getByRole("button", { name: /Count changed/ }));
    const panel = screen.getByRole("dialog");
    await user.selectOptions(within(panel).getByLabelText(/What happened/), "hatched");
    await user.clear(within(panel).getByLabelText(/How many/));
    await user.type(within(panel).getByLabelText(/How many/), "6");
    await user.click(within(panel).getByRole("button", { name: "Record it" }));

    const write = stored.writes.find((entry) => entry.store === "flockAdjustments");
    expect(write?.value).toMatchObject({ flockId: FLOCK.id, reason: "hatched", quantity: 6 });
  });

  it("adds a note as a dated line on top of the flock's notes", async () => {
    const user = userEvent.setup();
    view();

    await user.click(screen.getByRole("button", { name: /^Note$/ }));
    const panel = screen.getByRole("dialog");
    await user.type(within(panel).getByLabelText(/Note/), "New feeder in");
    await user.click(within(panel).getByRole("button", { name: "Save note" }));

    const write = stored.writes.find((entry) => entry.store === "flocks");
    expect(write?.id).toBe(FLOCK.id);
    expect(write?.value["notes"]).toMatch(/^\d{4}-\d{2}-\d{2}: New feeder in\n2026-10-01:/);
  });

  it("moves the flock to another coop and keeps a line saying so", async () => {
    const user = userEvent.setup();
    view();

    // Beside the coop's name, where a cow's page has Move her.
    const where = document.querySelector("[data-animal-where]") as HTMLElement;
    await user.click(within(where).getByRole("button", { name: "Move them" }));
    const panel = screen.getByRole("dialog");
    await user.click(within(panel).getByRole("button", { name: "Move them" }));

    const write = stored.writes.find((entry) => entry.store === "flocks");
    expect(write?.value["zoneId"]).toBe(RUN);
    expect(write?.value["notes"]).toMatch(/Moved from Hen house to Orchard run/);
  });

  it("keeps the flock's fields behind one disclosure, with the editor there", async () => {
    const user = userEvent.setup();
    view();

    expect(screen.queryByText("The one with the red door.")).toBeNull();
    const more = screen.getByRole("button", { name: "Details" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    await user.click(more);
    // The undated notes only — the dated line is already in History.
    expect(screen.getByText("The one with the red door.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Edit flock" }));
    expect(screen.getByRole("dialog", { name: /Edit The big coop/ })).toBeTruthy();
  });

  it("shows the birds kept by name in the coop, each with a note into the Log", () => {
    const hen = {
      id: "01ARZ3NDEKTSV4RRFFQ69G5B01" as Ulid,
      propertyId: PROPERTY,
      species: "chicken",
      name: "Henrietta",
      sex: "female",
      status: "active",
    } as Animal;
    const placement = {
      id: "01ARZ3NDEKTSV4RRFFQ69G5P01" as Ulid,
      animalId: hen.id,
      zoneId: COOP,
      periodFrom: new Date("2026-01-01"),
    } as ZoneAssignment;
    stored.current = { ...stored.current, animals: [hen], zoneAssignments: [placement] };
    view();

    const birds = screen.getByRole("list", { name: "Birds by name" });
    expect(within(birds).getByText("Henrietta")).toBeTruthy();
    expect(
      within(birds).getByRole("link", { name: "Note on Henrietta" }).getAttribute("href"),
    ).toBe(`/admin/log?kind=note&animals=${hen.id}&from=%2Fadmin%2Fchickens%2Fflock%2F${FLOCK.id}`);
    expect(birdHref(hen, [FLOCK], [placement])).toBe(`/admin/chickens/flock/${FLOCK.id}`);
    expect(birdHref(hen, [FLOCK], [])).toBe("/admin/chickens/flock");
  });

  it("moves an old name address to the id", () => {
    view("the-big-coop");
    expect(screen.getByRole("heading", { level: 1, name: "The big coop" })).toBeTruthy();
    expect(stored.replaced).toEqual([`/admin/chickens/flock/${FLOCK.id}`]);
  });

  it("says so when nothing answers to the address", () => {
    view("the-small-coop");
    expect(screen.getByText("No flock by that name")).toBeTruthy();
  });
});

describe("the flock's address", () => {
  it("is the id, even when two flocks share a name", () => {
    const twin = { ...FLOCK, id: "01ARZ3NDEKTSV4RRFFQ69G5F02" as Ulid, name: "The Big Coop!" };
    const flocks = [FLOCK, twin];
    expect(flockHref(twin)).toBe(`/admin/chickens/flock/${twin.id}`);
    expect(resolveFlockSlug("the-big-coop", flocks)).toEqual({ flock: FLOCK, stale: true });
    expect(resolveFlockSlug(twin.id, flocks)).toEqual({ flock: twin, stale: false });
  });

  it("is a record page: inside Animals › Flock, with no strips drawn", () => {
    const path = "/admin/chickens/flock/the-big-coop";
    expect(destinationFor(path)?.label).toBe("Animals");
    expect(sectionFor(path)?.href).toBe("/admin/chickens/flock");
  });

  it("carries the flock through the Log's contract", () => {
    expect(logHref({ kind: "eggs", flock: FLOCK.id, from: "/admin/chickens/flock/x" })).toBe(
      `/admin/log?kind=eggs&flock=${FLOCK.id}&from=%2Fadmin%2Fchickens%2Fflock%2Fx`,
    );
    expect(logHref({ kind: "eggs" })).toBe("/admin/log?kind=eggs");
  });
});

describe("a week of eggs", () => {
  it("counts this flock's baskets by day, tonight included, and the rate per bird", () => {
    const now = new Date("2026-10-20T07:00:00");
    const other = { ...BASKET, id: "01ARZ3NDEKTSV4RRFFQ69G5E02" as Ulid, flockId: undefined };
    const old = {
      ...BASKET,
      id: "01ARZ3NDEKTSV4RRFFQ69G5E03" as Ulid,
      collectedOn: new Date("2026-10-01T12:00:00"),
    };
    const trend = eggTrend({
      flock: FLOCK,
      adjustments: [],
      eggLogs: [BASKET, other, old],
      now,
    });

    expect(trend.days).toHaveLength(7);
    // Stored at midday, and still counted at seven in the morning.
    expect(trend.today).toBe(11);
    expect(trend.total).toBe(11);
    expect(trend.rate).toBeCloseTo(11 / 18 / 7);
  });
});

describe("the Log's eggs form, opened from a flock", () => {
  it("starts on the flock it was opened for", () => {
    const second = { ...FLOCK, id: "01ARZ3NDEKTSV4RRFFQ69G5F03" as Ulid, name: "Bantams" };
    stored.current = { flocks: [FLOCK, second] };
    stored.search = new URLSearchParams(`kind=eggs&flock=${second.id}`);
    render(
      <ToastProvider>
        <LogFlow propertyId={PROPERTY} actorId={ACTOR} />
      </ToastProvider>,
    );

    expect((screen.getByLabelText("Flock") as HTMLSelectElement).value).toBe(second.id);
  });
});

/** Days from today at midday, so a hold is live or over whenever this runs. */
function inDays(days: number): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 12);
}

const dayText = (value: Date) =>
  value.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

const WORMER = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5M01" as Ulid,
  givenOn: inDays(-3),
  product: "Wormer",
  lotNumber: "L-204",
  eggWithdrawalDays: 14,
};

describe("the flock's medicine (POULTRY-R12)", () => {
  it("records a medicine from its tile, with the days the label holds the eggs", async () => {
    const user = userEvent.setup();
    view();

    const actions = screen.getByRole("navigation", { name: "Log for this flock" });
    await user.click(within(actions).getByRole("button", { name: /Medicine/ }));
    const panel = screen.getByRole("dialog");
    await user.type(within(panel).getByLabelText(/What was given/), "Wormer");
    await user.type(within(panel).getByLabelText(/Egg withdrawal/), "14");
    // Said before it is saved: the day the eggs clear.
    expect(
      within(panel).getByText(new RegExp(`Eggs held until ${dayText(inDays(14))}`)),
    ).toBeTruthy();
    await user.type(within(panel).getByLabelText(/^Lot/), "L-204");
    await user.click(within(panel).getByRole("button", { name: "Save" }));

    const write = stored.writes.find((entry) => entry.store === "flocks");
    expect(write?.id).toBe(FLOCK.id);
    const saved = write?.value["medicines"] as Record<string, unknown>[];
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      product: "Wormer",
      eggWithdrawalDays: 14,
      lotNumber: "L-204",
    });
    expect((saved[0]?.["givenOn"] as Date).getHours()).toBe(12);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("will not save without the name on the bottle, or with part of a day", async () => {
    const user = userEvent.setup();
    view();

    await user.click(screen.getByRole("button", { name: /Add medicine/ }));
    const panel = screen.getByRole("dialog");
    await user.type(within(panel).getByLabelText(/What was given/), "   ");
    await user.click(within(panel).getByRole("button", { name: "Save" }));
    expect(within(panel).getByText(/Say what was given/)).toBeTruthy();

    await user.type(within(panel).getByLabelText(/What was given/), "Wormer");
    await user.type(within(panel).getByLabelText(/Egg withdrawal/), "2.5");
    await user.click(within(panel).getByRole("button", { name: "Save" }));
    // The field itself refuses part of a day; either way nothing is written.
    expect(stored.writes).toEqual([]);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("says the eggs are already clear for a medicine written down late", async () => {
    const user = userEvent.setup();
    view();

    await user.click(screen.getByRole("button", { name: /Add medicine/ }));
    const panel = screen.getByRole("dialog");
    await user.type(within(panel).getByLabelText(/What was given/), "Wormer");
    const given = within(panel).getByLabelText(/^Given/);
    await user.clear(given);
    const late = inDays(-30);
    const pad = (value: number) => String(value).padStart(2, "0");
    await user.type(
      given,
      `${late.getFullYear()}-${pad(late.getMonth() + 1)}-${pad(late.getDate())}`,
    );
    await user.type(within(panel).getByLabelText(/Egg withdrawal/), "14");

    expect(
      within(panel).getByText(`Eggs were held until ${dayText(inDays(-16))}. They are clear now.`),
    ).toBeTruthy();
    await user.click(within(panel).getByRole("button", { name: "Save" }));
    expect(
      screen.getByText(`Wormer recorded. Eggs clear since ${dayText(inDays(-16))}.`),
    ).toBeTruthy();
  });

  it("leads with the hold while the eggs are inside it, and says when they clear", () => {
    stored.current = { ...stored.current, flocks: [{ ...FLOCK, medicines: [WORMER] }] };
    view();

    const clears = dayText(inDays(11));
    const news = document.querySelector("[data-animal-news]") as HTMLElement;
    expect(news.textContent).toContain(`Eggs held until ${clears}`);
    expect(news.textContent).toContain("Wormer");

    const coming = screen.getByRole("list", { name: "Coming up" });
    expect(within(coming).getByText("Eggs clear")).toBeTruthy();
    expect(within(coming).getByText(new RegExp(`${clears}.*Wormer`))).toBeTruthy();

    const section = screen.getByRole("heading", { level: 2, name: "Medicine" }).closest("section");
    expect(within(section as HTMLElement).getByText(`Eggs held until ${clears}`)).toBeTruthy();
    expect(within(section as HTMLElement).getByText(/lot L-204/)).toBeTruthy();

    // And it is in the History, on the day it was given.
    const list = screen.getByRole("list", { name: "History for The big coop" });
    expect(within(list).getByText(/medicine.*lot L-204.*eggs held 14 days/)).toBeTruthy();
  });

  it("goes back to the eggs once the days are over", () => {
    const old = { ...WORMER, givenOn: inDays(-20) };
    stored.current = { ...stored.current, flocks: [{ ...FLOCK, medicines: [old] }] };
    view();

    expect(document.querySelector("[data-animal-news]")?.textContent).toBe(
      "No eggs collected today",
    );
    expect(screen.queryByRole("list", { name: "Coming up" })).toBeNull();
    expect(screen.getByText(`Eggs clear since ${dayText(inDays(-6))}`)).toBeTruthy();
  });

  it("holds the eggs while a medicated feed is on the flock's feeding plan", () => {
    const feed = {
      id: "01ARZ3NDEKTSV4RRFFQ69G5T01",
      name: "Chick starter",
      medicated: true,
      notForLayers: true,
    };
    const plan = {
      id: "01ARZ3NDEKTSV4RRFFQ69G5L01",
      active: true,
      flockIds: [FLOCK.id],
      animalIds: [],
      lines: [{ feedTypeId: feed.id }],
      updatedAt: new Date(),
    };
    stored.current = { ...stored.current, feedTypes: [feed], feedingPlans: [plan] };
    view();

    expect(document.querySelector("[data-animal-news]")?.textContent).toContain(
      "Eggs held while Chick starter is fed",
    );
    expect(screen.getByText("Eggs are held while Chick starter is fed")).toBeTruthy();
    expect(screen.getByText(/a medicated feed, not for laying hens/)).toBeTruthy();
  });

  it("asks before taking a medicine off, and takes its hold with it", async () => {
    const user = userEvent.setup();
    stored.current = { ...stored.current, flocks: [{ ...FLOCK, medicines: [WORMER] }] };
    view();

    await user.click(screen.getByRole("button", { name: /^Edit Wormer, given/ }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Take off" }));

    // Nothing is written until the question is answered.
    expect(stored.writes).toEqual([]);
    const ask = document.querySelector("dialog[data-tier]") as HTMLElement;
    expect(ask.textContent).toContain("Take off medicine Wormer");
    expect(ask.textContent).toContain("The hold it put on the eggs goes with it.");
    await user.click(within(ask).getByRole("button", { name: /Take off/ }));

    const write = stored.writes.find((entry) => entry.store === "flocks");
    expect(write?.value["medicines"]).toEqual([]);
  });

  it("changes an entry in place", async () => {
    const user = userEvent.setup();
    stored.current = { ...stored.current, flocks: [{ ...FLOCK, medicines: [WORMER] }] };
    view();

    await user.click(screen.getByRole("button", { name: /^Edit Wormer, given/ }));
    const panel = screen.getByRole("dialog");
    await user.clear(within(panel).getByLabelText(/Egg withdrawal/));
    await user.type(within(panel).getByLabelText(/Egg withdrawal/), "7");
    await user.click(within(panel).getByRole("button", { name: "Save" }));

    const saved = stored.writes.find((entry) => entry.store === "flocks")?.value["medicines"];
    expect(saved).toHaveLength(1);
    expect((saved as Record<string, unknown>[])[0]).toMatchObject({
      id: WORMER.id,
      product: "Wormer",
      eggWithdrawalDays: 7,
    });
  });
});
