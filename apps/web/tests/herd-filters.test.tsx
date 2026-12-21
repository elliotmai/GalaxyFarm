import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";
import type { CattleProfile } from "@galaxy-farm/module-cattle";

/**
 * Narrowing the herd by breed (spec §5.2, §7 `/admin/cattle`).
 *
 * Breed is the one filter that has to look somewhere other than the animal:
 * it lives on the cattle profile, so the row and the filter both have to find
 * the profile belonging to an animal. That lookup used to be declared below
 * the filter that calls it — a `const` read before its own initializer, which
 * is a `ReferenceError` rather than an `undefined`. Nothing caught it because
 * nothing reads it until a breed is actually chosen: the herd loads, the panel
 * opens, and the screen dies on the first selection.
 *
 * So this drives the control rather than asserting on the helper. The bug was
 * in the order the file was written in, and only rendering it finds that.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
  useRecord: () => ({ record: undefined, loading: false }),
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
  usePathname: () => "/admin/cattle",
  useRouter: () => ({ push: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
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
const { HerdScreen } = await import("../app/(admin)/admin/cattle/_components/herd-screen.js");

let made = 0;
function animal(name: string): Animal {
  made += 1;
  return {
    id: `01ARZ3NDEKTSV4RRFFQ69G5A${String(made).padStart(2, "0")}` as Ulid,
    propertyId: PROPERTY,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    species: "cattle",
    name,
    sex: "female",
    dobIsEstimate: false,
    status: "active",
    ownership: "own",
    safetyLevel: 1,
    photoKeys: [],
  } as Animal;
}

function profile(animalId: Ulid, breed: string): CattleProfile {
  made += 1;
  return {
    id: `01ARZ3NDEKTSV4RRFFQ69G5C${String(made).padStart(2, "0")}` as Ulid,
    propertyId: PROPERTY,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    animalId,
    // The stated breed rather than a percentage makeup: what somebody typed is
    // what `breedsOf` prefers, and it keeps this fixture about the filter.
    breed: [breed],
    breedComposition: [],
    geneticTests: [],
    registrations: [],
  } satisfies CattleProfile;
}

const ANDROMEDA = animal("Andromeda");
const CASSIOPEIA = animal("Cassiopeia");

beforeEach(() => {
  stored.current = {
    animals: [ANDROMEDA, CASSIOPEIA],
    zones: [],
    calvingRecords: [],
    breedingRecords: [],
    zoneAssignments: [],
    healthRecords: [],
    cattleProfiles: [profile(ANDROMEDA.id, "Maine-Anjou"), profile(CASSIOPEIA.id, "Shorthorn")],
  };
});

function view() {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <HerdScreen propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

describe("the breed filter", () => {
  it("narrows the herd to one breed rather than throwing", async () => {
    view();

    // The rows, by their links. The whole row is the link, so its name is the
    // tag, the name and the muted line together — matched on the name alone.
    expect(screen.getByRole("link", { name: /Andromeda/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Cassiopeia/ })).toBeInTheDocument();

    // The filters are behind one button until they are wanted, and their
    // controls are unmounted rather than hidden while they are.
    expect(screen.queryByLabelText("Breed")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /^Filters/ }));
    await userEvent.selectOptions(screen.getByLabelText("Breed"), "Maine-Anjou");

    expect(screen.getByRole("link", { name: /Andromeda/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Cassiopeia/ })).toBeNull();
    expect(screen.getByText(/Showing 1 of 2/)).toBeInTheDocument();
  });

  it("keeps saying what is on once the filters are closed", async () => {
    view();

    await userEvent.click(screen.getByRole("button", { name: /^Filters/ }));
    await userEvent.selectOptions(screen.getByLabelText("Breed"), "Maine-Anjou");
    await userEvent.click(screen.getByRole("button", { name: "Show 1" }));

    // Folded away, but never silent: a narrowed list that does not say so
    // reads as a smaller herd.
    expect(screen.queryByLabelText("Breed")).toBeNull();
    expect(screen.getByText(/Breed: Maine-Anjou/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Filters (1)" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByRole("link", { name: /Cassiopeia/ })).toBeInTheDocument();
  });
});

describe("the herd list", () => {
  it("counts the head and opens the editor in a dialog", async () => {
    view();

    expect(screen.getByRole("heading", { level: 1, name: /^Cattle/ })).toBeInTheDocument();
    // The head is said once in the header and again over the group it is
    // listed under (a "Needs attention" group shows its own count now).
    expect(screen.getAllByText("2 head").length).toBeGreaterThan(0);

    // Two add buttons are drawn — the header one for a laptop, the floating
    // one for a phone — and CSS decides which shows. Either opens the same.
    await userEvent.click(screen.getAllByRole("button", { name: /Add animal/ })[0]!);
    expect(screen.getByRole("dialog", { name: "Add animal" })).toBeInTheDocument();
  });

  it("narrows the herd to one class from Filters, and back again", async () => {
    // A bull makes the class worth choosing: the two cows are heifers by
    // age, so on their own they would all fall in one class.
    const ORION = { ...animal("Orion"), sex: "male" } as Animal;
    stored.current = { ...stored.current, animals: [ANDROMEDA, CASSIOPEIA, ORION] };
    view();

    // The class is a select inside the Filters panel, with each class's count.
    await userEvent.click(screen.getByRole("button", { name: /^Filters/ }));
    const cls = screen.getByLabelText("Class");
    const bulls = within(cls).getByRole("option", { name: /^Bull/ }).getAttribute("value") ?? "";
    await userEvent.selectOptions(cls, bulls);
    await userEvent.click(screen.getByRole("button", { name: "Show 1" }));

    expect(screen.getByRole("link", { name: /Orion/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Andromeda/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Cassiopeia/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Filters (1)" })).toBeInTheDocument();

    // Back to every class: the panel's own Clear filters.
    await userEvent.click(screen.getByRole("button", { name: "Filters (1)" }));
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    await userEvent.click(screen.getByRole("button", { name: "Show 3" }));

    expect(screen.getByRole("link", { name: /Andromeda/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Cassiopeia/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Orion/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Filters" })).toBeInTheDocument();
  });

  it("goes back to every class by choosing Every class in the select itself", async () => {
    const ORION = { ...animal("Orion"), sex: "male" } as Animal;
    stored.current = { ...stored.current, animals: [ANDROMEDA, CASSIOPEIA, ORION] };
    view();

    await userEvent.click(screen.getByRole("button", { name: /^Filters/ }));
    const cls = screen.getByLabelText("Class");
    const bulls = within(cls).getByRole("option", { name: /^Bull/ }).getAttribute("value") ?? "";
    await userEvent.selectOptions(cls, bulls);
    await userEvent.click(screen.getByRole("button", { name: /^Show \d+$/ }));
    expect(screen.queryByRole("link", { name: /Andromeda/ })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: /^Filters/ }));
    await userEvent.selectOptions(screen.getByLabelText("Class"), "Every class");
    await userEvent.click(screen.getByRole("button", { name: /^Show \d+$/ }));

    expect(screen.getByRole("link", { name: /Andromeda/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Orion/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Filters" })).toBeInTheDocument();
  });
});

describe("the customers' side", () => {
  it("lists only their cattle that are here, edited on the owner's page", async () => {
    const OWNER = "01ARZ3NDEKTSV4RRFFQ69G5K01" as Ulid;
    const here = {
      ...animal("Boarder"),
      ownership: "client",
      ownerId: OWNER,
      status: "boarding",
    } as Animal;
    const home = {
      ...animal("Homebody"),
      ownership: "client",
      ownerId: OWNER,
      status: "departed",
    } as Animal;
    stored.current = {
      ...stored.current,
      animals: [ANDROMEDA, here, home],
      contacts: [
        {
          id: OWNER,
          propertyId: PROPERTY,
          createdAt: new Date("2026-01-01"),
          updatedAt: new Date("2026-01-01"),
          name: "Butch Haney",
          lastName: "Haney",
          tags: ["customer"],
          phones: [],
          emails: [],
        },
      ],
    };
    const { container } = view();

    // The herd opens on everybody here, and a customer's tag wears her owner's band.
    expect(screen.getByRole("link", { name: /Andromeda/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Boarder/ })).toBeInTheDocument();
    expect(
      [...container.querySelectorAll("[data-owner-band]")].map((band) => band.textContent),
    ).toEqual(["Haney"]);

    await userEvent.click(screen.getByRole("button", { name: /Customers'/ }));

    expect(screen.getByRole("link", { name: /Boarder/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Andromeda/ })).toBeNull();
    // At home is on Haney's page, not here.
    expect(screen.queryByRole("link", { name: /Homebody/ })).toBeNull();
    // Her pencil is on the list, and goes to her owner's page rather than opening an editor here.
    await userEvent.click(screen.getAllByRole("button", { name: "List" })[0] as HTMLElement);
    expect(screen.getByRole("link", { name: /Edit in Butch Haney's herd/ })).toHaveAttribute(
      "href",
      `/admin/contacts?open=${OWNER}`,
    );
  });
});

describe("the herd as ear tags", () => {
  it("groups the tags by where the cattle stand, with the unplaced last", () => {
    const zone = (id: string, name: string, indoor: boolean) => ({
      id: id as Ulid,
      propertyId: PROPERTY,
      name,
      type: indoor ? "barn" : "pasture",
      indoor,
      active: true,
      resting: false,
    });
    const NORTH = zone("01ARZ3NDEKTSV4RRFFQ69G5Z01", "North pasture", false);
    const BARN = zone("01ARZ3NDEKTSV4RRFFQ69G5Z02", "Barn", true);
    const placed = (id: string, zoneId: Ulid) => ({
      id,
      propertyId: PROPERTY,
      animalId: ANDROMEDA.id,
      zoneId,
      slot: "outside",
      periodFrom: new Date("2026-01-02"),
    });
    stored.current = {
      ...stored.current,
      zones: [BARN, NORTH],
      // Shut in the barn tonight and out on the pasture: she is drawn once, on the pasture.
      zoneAssignments: [
        placed("01ARZ3NDEKTSV4RRFFQ69G5P01", BARN.id),
        placed("01ARZ3NDEKTSV4RRFFQ69G5P02", NORTH.id),
      ],
    };
    view();

    const north = screen.getByRole("list", { name: "North pasture" });
    expect(within(north).getAllByRole("link")).toHaveLength(1);
    expect(within(north).getByRole("link", { name: /Andromeda/ })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Barn" })).toBeNull();
    const loose = screen.getByRole("list", { name: "No pen or pasture" });
    expect(within(loose).getByRole("link", { name: /Cassiopeia/ })).toBeInTheDocument();
    // The loose ends come after the places.
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(["North pasture1 head", "No pen or pasture1 head"]);
  });

  it("heads a picked pen with that pen, not the pasture she is also on", () => {
    const zone = (id: string, name: string, indoor: boolean) => ({
      id: id as Ulid,
      propertyId: PROPERTY,
      name,
      type: indoor ? "barn" : "pasture",
      indoor,
      active: true,
      resting: false,
    });
    const NORTH = zone("01ARZ3NDEKTSV4RRFFQ69G5Z01", "North pasture", false);
    const BARN = zone("01ARZ3NDEKTSV4RRFFQ69G5Z02", "Barn", true);
    const placed = (id: string, zoneId: Ulid) => ({
      id,
      propertyId: PROPERTY,
      animalId: ANDROMEDA.id,
      zoneId,
      slot: "outside",
      periodFrom: new Date("2026-01-02"),
    });
    stored.current = {
      ...stored.current,
      zones: [BARN, NORTH],
      zoneAssignments: [
        placed("01ARZ3NDEKTSV4RRFFQ69G5P01", BARN.id),
        placed("01ARZ3NDEKTSV4RRFFQ69G5P02", NORTH.id),
      ],
    };
    window.history.replaceState(null, "", `/admin/cattle#pen=${BARN.id}`);
    try {
      view();
      const barn = screen.getByRole("list", { name: "Barn" });
      expect(within(barn).getByRole("link", { name: /Andromeda/ })).toBeInTheDocument();
      expect(screen.queryByRole("list", { name: "North pasture" })).toBeNull();
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });
});

describe("the herd in the hash", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("opens on the search the hash names, and writes what is typed after a pause", async () => {
    window.history.replaceState(null, "", "/admin/cattle#q=Andromeda");
    view();
    expect(screen.getByRole("link", { name: /Andromeda/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Cassiopeia/ })).toBeNull();

    const box = screen.getByPlaceholderText("Find by name or tag");
    await userEvent.clear(box);
    await userEvent.type(box, "Cass");
    await waitFor(() => expect(window.location.hash).toBe("#q=Cass"));
    expect(screen.getByRole("link", { name: /Cassiopeia/ })).toBeInTheDocument();
  });

  it("shows every pen when the hash names a pen this farm does not have", () => {
    window.history.replaceState(null, "", "/admin/cattle#pen=01ARZ3NDEKTSV4RRFFQ69GNOPE");
    view();
    expect(screen.getByRole("link", { name: /Andromeda/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Cassiopeia/ })).toBeInTheDocument();
  });

  it("sorts the papers table from the hash, and writes the sort on a header press", async () => {
    window.history.replaceState(null, "", "/admin/cattle#layout=papers&sort=color&dir=desc");
    view();
    // The sorted column carries an arrow in its name, so match the start only.
    const header = screen.getByRole("button", { name: /^Color/ });
    expect(header).toHaveAttribute("aria-sort", "descending");

    await userEvent.click(header);
    expect(window.location.hash).toBe("#layout=papers&sort=color");
    expect(screen.getByRole("button", { name: /^Color/ })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
  });
});
