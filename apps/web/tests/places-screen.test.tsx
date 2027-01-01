import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Ulid, Zone, ZoneAssignment } from "@galaxy-farm/core";

/**
 * Places (look K4): the plan with a head count on every pasture and pen, the
 * place that opens under it, and a place's own page.
 *
 * One Animal model serves cattle, the flock, the pets and the horses, so a
 * count taken off the unfiltered list would be a count of the whole
 * menagerie. Stock is counted by the head, poultry by the bird, and a dog is
 * neither. Made-up places, animals and machines only.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;

const stored = vi.hoisted(() => ({
  current: {} as Record<string, readonly unknown[]>,
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
  useRecord: () => ({ record: undefined, loading: false }),
  useStoresReady: () => true,
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async () => ({ ok: true, value: {} }),
    update: async () => ({ ok: true, value: {} }),
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/farm",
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
  useSyncEngine: () => ({
    store: undefined,
    syncNow: async () => {},
    retryStuck: async () => {},
  }),
}));

const { ToastProvider, ConfirmProvider } = await import("@galaxy-farm/ui");
const { PlacesScreen } = await import("../app/(admin)/admin/farm/_components/places-screen.js");
const { PlaceScreen } = await import("../app/(admin)/admin/farm/_components/place-screen.js");

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5${String(n).padStart(3, "0")}` as Ulid;
const record = {
  propertyId: PROPERTY,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
};

function animal(n: number, fields: Partial<Animal> & Pick<Animal, "species" | "name">): Animal {
  return {
    ...record,
    id: id(n),
    sex: "female",
    dobIsEstimate: false,
    status: "active",
    ownership: "own",
    safetyLevel: 1,
    photoKeys: [],
    ...fields,
  } as Animal;
}

function zone(n: number, name: string, fields: Partial<Zone> = {}): Zone {
  return {
    ...record,
    id: id(n),
    name,
    type: "pasture",
    indoor: false,
    baselineSafetyLevel: 1,
    waterSourceIds: [],
    resting: false,
    active: true,
    ...fields,
  } as Zone;
}

function placed(n: number, animalId: Ulid, zoneId: Ulid, fields: Partial<ZoneAssignment> = {}) {
  return {
    ...record,
    id: id(n),
    animalId,
    zoneId,
    slot: "outside",
    periodFrom: new Date("2026-11-29T09:00:00"),
    ...fields,
  } as ZoneAssignment;
}

const OUTLINE = [
  { lat: 39.1, lng: -84.5 },
  { lat: 39.1, lng: -84.499 },
  { lat: 39.101, lng: -84.499 },
];
const OUTLINE_2 = OUTLINE.map((point) => ({ lat: point.lat + 0.002, lng: point.lng }));

const EAST = zone(100, "East pasture", { boundary: OUTLINE });
const SOUTH = zone(101, "South paddock", { boundary: OUTLINE_2, resting: true });
const BARN = zone(102, "Barn", { type: "barn", indoor: true });
const STALL = zone(103, "Stall 1", { type: "stall", indoor: true, parentZoneId: BARN.id });
const COOP = zone(104, "Coop", { type: "coop" });
const GARDEN = zone(105, "Kitchen garden", { type: "garden_area" });

const MAPLE = animal(1, { species: "cattle", name: "Maple", tagNumber: "31" });
const HAZEL = animal(2, { species: "cattle", name: "Hazel", tagNumber: "33" });
const COMET = animal(3, { species: "horse", name: "Comet", safetyLevel: 4 });
const BISCUIT = animal(4, { species: "dog", name: "Biscuit" });
const VEGA = animal(5, { species: "cattle", name: "Vega", status: "sold" });

/** A job written down for today at one place. */
function job(n: number, title: string, zoneId: Ulid, fields: Record<string, unknown> = {}) {
  const due = new Date();
  // The last moment of today: 11 pm made every job late for the day's last hour.
  due.setHours(23, 59, 59, 999);
  return { ...record, id: id(n), title, dueAt: due, zoneId, ...fields };
}

function seed(extra: Record<string, readonly unknown[]> = {}) {
  stored.current = {
    zones: [EAST, SOUTH, BARN, STALL, COOP, GARDEN],
    animals: [MAPLE, HAZEL, COMET, BISCUIT, VEGA],
    zoneAssignments: [
      placed(200, MAPLE.id, EAST.id),
      placed(201, HAZEL.id, EAST.id),
      placed(202, COMET.id, STALL.id, { slot: "inside" }),
      // A slip on the map: a dog is not standing in a pasture.
      placed(203, BISCUIT.id, EAST.id),
      placed(204, VEGA.id, EAST.id),
    ],
    flocks: [
      {
        ...record,
        id: id(300),
        name: "Layers",
        species: "chicken",
        zoneId: COOP.id,
        openingCount: 18,
        active: true,
      },
    ],
    beds: [
      {
        ...record,
        id: id(400),
        zoneId: GARDEN.id,
        name: "Bed 1",
        type: "raised_bed",
        active: true,
      },
      {
        ...record,
        id: id(401),
        zoneId: GARDEN.id,
        name: "Bed 2",
        type: "raised_bed",
        active: true,
      },
    ],
    ...extra,
  };
}

function wrap(node: React.ReactNode) {
  return render(
    <ToastProvider>
      <ConfirmProvider>{node}</ConfirmProvider>
    </ToastProvider>,
  );
}
const tab = () => wrap(<PlacesScreen propertyId={PROPERTY} actorId={ACTOR} />);
const page = (zoneId: string) =>
  wrap(<PlaceScreen propertyId={PROPERTY} actorId={ACTOR} zoneId={zoneId} />);

const row = (container: HTMLElement, zone: Zone) =>
  container.querySelector(`[data-place-row="${zone.id}"]`) as HTMLElement;

// The records below are from 2026, and a date from another year says its year.
afterEach(() => vi.useRealTimers());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-15T12:00:00") });
  window.history.replaceState(null, "", "/admin/farm");
  seed();
});

describe("the Places tab", () => {
  it("counts stock by the head and poultry by the bird, and leaves out the dog and the sold cow", () => {
    tab();
    expect(screen.getByText("3 head, 18 birds on the place")).toBeInTheDocument();
  });

  it("gives every place a line with its head count, a stall set in under its barn", () => {
    const { container } = tab();
    expect(row(container, EAST).textContent).toContain("2 head");
    expect(row(container, SOUTH).textContent).toContain("Empty, resting");
    expect(row(container, BARN).textContent).toContain("1 head");
    expect(row(container, STALL).textContent).toContain("1 head");
    expect(row(container, STALL).className).toContain("pl-8");
    expect(row(container, COOP).textContent).toContain("18 birds");
    expect(row(container, GARDEN).textContent).toContain("2 beds");
  });

  it("leads a line to the place's own page by its id, never its name", () => {
    const { container } = tab();
    expect(row(container, EAST).getAttribute("href")).toBe(`/admin/farm/${EAST.id}`);
  });

  it("shows the handling level a horse gives the stall she is in, and the barn around it", () => {
    const { container } = tab();
    expect(row(container, STALL).querySelector('[data-safety-level="4"]')).not.toBeNull();
    expect(row(container, BARN).querySelector('[data-safety-level="4"]')).not.toBeNull();
    expect(row(container, EAST).querySelector("[data-safety-level]")).toBeNull();
  });

  it("writes a count on every outlined pasture, a 0 on an empty one", () => {
    const { container } = tab();
    const count = (zone: Zone) =>
      container.querySelector(`[data-count="${zone.id}"]`)?.textContent ?? "";
    expect(count(EAST)).toContain("2");
    expect(count(SOUTH)).toContain("0");
  });

  it("says what is late at a place, on its line and on the plan", () => {
    seed({
      tasks: [
        job(500, "Check water", EAST.id, { dueAt: new Date("2026-01-05T09:00:00") }),
        job(501, "Feed heifers", EAST.id),
      ],
    });
    const { container } = tab();
    expect(row(container, EAST).textContent).toContain("1 late");
    expect(row(container, EAST).textContent).toContain("1 to do");
    expect(container.querySelector(`path[data-zone="${EAST.id}"]`)).toHaveAttribute("data-late");
  });

  it("opens a place under the plan when it is tapped, and closes it again", () => {
    seed({ tasks: [job(501, "Feed heifers", EAST.id)] });
    const { container } = tab();
    expect(container.querySelector("[data-picked-place]")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "East pasture, 2 head" }));

    const panel = container.querySelector("[data-picked-place]") as HTMLElement;
    expect(window.location.hash).toBe(`#place=${EAST.id}`);
    expect(within(panel).getByRole("heading", { name: "East pasture" })).toBeInTheDocument();
    expect(within(panel).getByText("Feed heifers")).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: /Maple/ })).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: /Hazel/ })).toBeInTheDocument();
    expect(within(panel).queryByRole("link", { name: /Biscuit/ })).toBeNull();
    expect(within(panel).getByRole("link", { name: "Open East pasture" })).toHaveAttribute(
      "href",
      `/admin/farm/${EAST.id}`,
    );

    fireEvent.click(within(panel).getByRole("button", { name: "Close East pasture" }));
    expect(container.querySelector("[data-picked-place]")).toBeNull();
  });

  it("lists the machines, the one that is down first", () => {
    seed({
      equipment: [
        {
          ...record,
          id: id(600),
          name: "Gator",
          category: "vehicle",
          status: "in_service",
          photoKeys: [],
        },
        {
          ...record,
          id: id(601),
          name: "Tractor",
          category: "vehicle",
          status: "down",
          photoKeys: [],
        },
        {
          ...record,
          id: id(602),
          name: "Old mower",
          category: "implement",
          status: "sold",
          photoKeys: [],
        },
      ],
    });
    const { container } = tab();
    const machines = [...container.querySelectorAll("[data-machine-row]")];
    expect(machines.map((machine) => machine.textContent)).toEqual(["TractorDown", "GatorVehicle"]);
    expect(machines[0]?.getAttribute("href")).toBe(`/admin/equipment/${id(601)}`);
  });

  it("keeps the rest of what the place runs on one tap away", () => {
    tab();
    for (const href of ["/admin/pastures", "/admin/feed", "/admin/equipment", "/admin/garden"]) {
      expect(document.querySelector(`a[href="${href}"]`)).not.toBeNull();
    }
  });

  it("says how to get a plan when no place has an outline", () => {
    seed({ zones: [BARN, STALL] });
    const { container } = tab();
    expect(container.querySelector("svg[aria-label='Plan of the place']")).toBeNull();
    expect(screen.getByRole("link", { name: "Draw them on the map" })).toHaveAttribute(
      "href",
      "/admin/map",
    );
  });
});

describe("one place", () => {
  it("opens with its jobs, then who is here, then one log for all of them", () => {
    seed({ tasks: [job(501, "Feed heifers", EAST.id)] });
    const { container } = page(EAST.id);

    expect(screen.getByRole("heading", { level: 1, name: "East pasture" })).toBeInTheDocument();
    expect(container.querySelector("[data-place-facts]")?.textContent).toBe(
      "2 head. Here since Nov 29.",
    );
    const order = [...container.querySelectorAll("h2")].map((heading) => heading.textContent);
    expect(order).toEqual(["To do here", "Here now", "Lately here"]);

    expect(screen.getByRole("link", { name: "Log for both" })).toHaveAttribute(
      "href",
      `/admin/log?animals=${HAZEL.id},${MAPLE.id}&from=${encodeURIComponent(`/admin/farm/${EAST.id}`)}`,
    );
    expect(screen.getByRole("link", { name: "Move in or out" })).toHaveAttribute(
      "href",
      `/admin/log?kind=move&from=${encodeURIComponent(`/admin/farm/${EAST.id}`)}`,
    );
  });

  it("says what happened here lately, the dog's slip left out", () => {
    const { container } = page(EAST.id);
    const lines = [...container.querySelectorAll("[data-place-history] li")].map(
      (line) => line.textContent,
    );
    expect(lines).toEqual(["Maple 31, Hazel 33 and Vega moved inNov 29"]);
  });

  it("starts a move into an empty place on that place", () => {
    page(SOUTH.id);
    expect(screen.getByText("Nobody is here. It is resting.")).toBeInTheDocument();
    expect(screen.getByText("Nothing to do here today.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Log for/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Move animals in" })).toHaveAttribute(
      "href",
      `/admin/log?kind=move&to=${SOUTH.id}&from=${encodeURIComponent(`/admin/farm/${SOUTH.id}`)}`,
    );
  });

  it("gathers a barn's stalls: who is in them, and each stall a line of its own", () => {
    const { container } = page(BARN.id);
    expect(container.querySelector("[data-here-now] a")?.textContent).toContain("Comet");
    expect(screen.getByRole("link", { name: "Log for Comet" })).toBeInTheDocument();
    expect(row(container, STALL).getAttribute("href")).toBe(`/admin/farm/${STALL.id}`);
  });

  it("makes a coop's one log the egg count", () => {
    page(COOP.id);
    expect(screen.getByRole("link", { name: "Collect eggs" })).toHaveAttribute(
      "href",
      `/admin/log?kind=eggs&flock=${id(300)}&from=${encodeURIComponent(`/admin/farm/${COOP.id}`)}`,
    );
    expect(screen.queryByRole("link", { name: /Move/ })).toBeNull();
  });

  it("gives each flock in a coop its own egg count", () => {
    const flock = (n: number, name: string) => ({
      ...record,
      id: id(n),
      name,
      species: "chicken",
      zoneId: COOP.id,
      openingCount: 9,
      active: true,
    });
    seed({ flocks: [flock(300, "Layers"), flock(301, "Pullets")] });
    page(COOP.id);
    expect(screen.getByRole("link", { name: "Collect eggs, Layers" })).toHaveAttribute(
      "href",
      expect.stringContaining(`flock=${id(300)}`),
    );
    expect(screen.getByRole("link", { name: "Collect eggs, Pullets" })).toHaveAttribute(
      "href",
      expect.stringContaining(`flock=${id(301)}`),
    );
  });

  it("lists a garden's beds with what is in the ground", () => {
    seed({
      varieties: [{ ...record, id: id(700), cropId: id(701), name: "Cherokee Purple" }],
      plantings: [
        {
          ...record,
          id: id(710),
          bedId: id(400),
          varietyId: id(700),
          method: "transplant",
          status: "growing",
        },
        {
          ...record,
          id: id(711),
          bedId: id(401),
          varietyId: id(700),
          method: "transplant",
          status: "finished",
        },
      ],
    });
    page(GARDEN.id);
    expect(screen.getByText("Cherokee Purple")).toBeInTheDocument();
    expect(screen.getByText("Nothing in the ground")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the garden" })).toHaveAttribute(
      "href",
      "/admin/garden",
    );
  });

  it("shows where it is on a small plan, and leads back to the plan with it picked", () => {
    page(EAST.id);
    expect(screen.getByRole("link", { name: "Show on the plan of the place" })).toHaveAttribute(
      "href",
      `/admin/farm#place=${EAST.id}`,
    );
  });

  it("says so when the address names no place on file", () => {
    page(id(999));
    expect(screen.getByText("This place is not on file")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All places" })).toHaveAttribute("href", "/admin/farm");
  });
});
