import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";

/**
 * The Animals list (V2 Animals).
 *
 * One list across species. Pinned: every species shows up with a chip that
 * counts it, a flock is one row counted from its log, rows go to each
 * species' own screen, and Select hands the picked ids to the Log flow in the
 * `?animals=` contract it reads.
 *
 * Filters, the sort and the search live in the hash (decision 79).
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;

const stored = vi.hoisted(() => ({
  current: {} as Record<string, readonly unknown[]>,
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
}));

// The legacy-link hand-off goes through the router; here it is a plain address write.
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: (href: string) => window.history.replaceState(window.history.state, "", href),
    push: () => {},
  }),
}));

const { AnimalsScreen } =
  await import("../app/(admin)/admin/animals/_components/animals-screen.js");

function animal(id: string, fields: Partial<Animal>): Animal {
  return {
    id: id as Ulid,
    propertyId: PROPERTY,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    species: "cattle",
    sex: "female",
    dobIsEstimate: false,
    status: "active",
    ownership: "own",
    safetyLevel: 2,
    photoKeys: [],
    ...fields,
  } as Animal;
}

const ROSIE = animal("01ARZ3NDEKTSV4RRFFQ69G5A01", { name: "Rosie", tagNumber: "214" });
const BISCUIT = animal("01ARZ3NDEKTSV4RRFFQ69G5A02", { name: "Biscuit", species: "horse" });
const SCOUT = animal("01ARZ3NDEKTSV4RRFFQ69G5A03", { name: "Scout", species: "dog", sex: "male" });
const SOLD = animal("01ARZ3NDEKTSV4RRFFQ69G5A04", { name: "Gone", status: "sold" });
/** Three more cows: a list shows its search, filters and Select from six rows (audit C19). */
const MORE = [
  animal("01ARZ3NDEKTSV4RRFFQ69G5A11", { name: "Hazel" }),
  animal("01ARZ3NDEKTSV4RRFFQ69G5A12", { name: "Ivy" }),
  animal("01ARZ3NDEKTSV4RRFFQ69G5A13", { name: "June" }),
];
const withMore = () => {
  stored.current = {
    ...stored.current,
    animals: [...(stored.current["animals"] as readonly Animal[]), ...MORE],
  };
};

const FLOCK = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5F01" as Ulid,
  propertyId: PROPERTY,
  name: "Layers",
  species: "chicken",
  openingCount: 18,
  active: true,
};

beforeEach(() => {
  window.history.replaceState(null, "", "/admin/animals");
  stored.current = {
    animals: [ROSIE, BISCUIT, SCOUT, SOLD],
    flocks: [FLOCK],
    flockAdjustments: [],
  };
});

describe("the Animals list", () => {
  it("lists every species as tiles, with the species across the top", async () => {
    const user = userEvent.setup();
    render(<AnimalsScreen propertyId={PROPERTY} />);

    const list = screen.getByRole("list", { name: "Animals on this property" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(4);
    // A flock has no face: its head count stands where one would.
    expect(screen.getByRole("link", { name: /Layers/ }).textContent).toBe("18birdsLayers");

    // Rows go to each species' own screen.
    // Animal links carry the id only (the record's URL rule), never the name or tag.
    expect(screen.getByRole("link", { name: /Rosie 214/ }).getAttribute("href")).toBe(
      `/admin/cattle/${ROSIE.id}`,
    );
    expect(screen.getByRole("link", { name: /Biscuit/ }).getAttribute("href")).toBe(
      `/admin/horses/${BISCUIT.id}`,
    );
    expect(screen.getByRole("link", { name: /Scout/ }).getAttribute("href")).toBe(
      `/admin/pets/${SCOUT.id}`,
    );
    expect(screen.getByRole("link", { name: /Layers/ }).getAttribute("href")).toBe(
      `/admin/chickens/flock/${FLOCK.id}`,
    );

    // Each species' cell opens that species' own page.
    const herds = screen.getByRole("navigation", { name: "Species" });
    expect(within(herds).getByRole("link", { name: /Pets/ }).getAttribute("href")).toBe(
      "/admin/pets/dogs",
    );
    expect(
      within(herds)
        .getByRole("link", { name: /Chickens/ })
        .getAttribute("href"),
    ).toBe("/admin/chickens/flock");
    // The pets share one cell; each kind is spelled out on a pet page.
    expect(within(herds).queryByRole("link", { name: /Dogs/ })).toBeNull();

    // The sold cow is folded away, not lost.
    await user.click(screen.getByRole("button", { name: "Show 1 no longer here" }));
    expect(
      within(screen.getByRole("list", { name: "Animals on this property" })).getAllByRole(
        "listitem",
      ),
    ).toHaveLength(5);
    expect(screen.getByText("Gone")).toBeTruthy();
  });

  it("is each species' own page, with that species and its own Add", async () => {
    const user = userEvent.setup();
    let added = 0;
    render(
      <AnimalsScreen
        propertyId={PROPERTY}
        species="dogs"
        basePath="/admin/pets/dogs"
        add={{
          label: "Add dog",
          render: () => {
            added += 1;
            return <p>The dog form</p>;
          },
        }}
      />,
    );

    expect(screen.getByRole("heading", { level: 1, name: /^Dogs/ })).toBeTruthy();
    const list = screen.getByRole("list", { name: "Dogs on this property" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((row) => row.textContent),
    ).toEqual([expect.stringContaining("Scout")]);
    // The other species are one tap away from a species page.
    expect(screen.getByRole("link", { name: /Cattle/ }).getAttribute("href")).toBe("/admin/cattle");
    // One dog is read at a glance: no search, filters or Select yet.
    expect(screen.queryByLabelText("Find an animal")).toBeNull();
    expect(screen.queryByRole("button", { name: /Filter & group/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Select" })).toBeNull();

    await user.click(screen.getAllByRole("button", { name: /Add dog/ })[0] as HTMLElement);
    expect(screen.getByText("The dog form")).toBeTruthy();
    expect(added).toBeGreaterThan(0);
  });

  it("keeps the tools on a short list a link has grouped, so the grouping can be undone", () => {
    window.history.replaceState(null, "", "/admin/animals#by=sex");
    render(<AnimalsScreen propertyId={PROPERTY} />);
    expect(screen.getByRole("button", { name: /Filter & group/ })).toBeTruthy();
    expect(screen.getByText(/Grouped by sex/)).toBeTruthy();
  });

  it("searches by name or tag", async () => {
    const user = userEvent.setup();
    withMore();
    render(<AnimalsScreen propertyId={PROPERTY} />);

    await user.type(screen.getByLabelText("Find an animal"), "214");
    const list = screen.getByRole("list", { name: "Animals on this property" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    // A cow is her ear tag: her name first, her number under it.
    const rosie = within(list).getByRole("link", { name: "Rosie 214" });
    expect(rosie.querySelector("[data-tag-lead]")?.textContent).toBe("Rosie");
  });

  it("selects several and hands them to the Log", async () => {
    const user = userEvent.setup();
    withMore();
    render(<AnimalsScreen propertyId={PROPERTY} />);

    await user.click(screen.getByRole("button", { name: "Select" }));
    expect(screen.getByText("Log for them").getAttribute("aria-disabled")).toBe("true");

    // A flock is not an animal the Log can take, so it is not offered.
    expect(screen.queryByRole("checkbox", { name: "Layers" })).toBeNull();

    await user.click(screen.getByRole("checkbox", { name: "Rosie 214" }));
    await user.click(screen.getByRole("checkbox", { name: "Biscuit" }));
    expect(screen.getByRole("checkbox", { name: "Rosie 214" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(screen.getByText("2 selected")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Log for them" }).getAttribute("href")).toBe(
      `/admin/log?animals=${ROSIE.id},${BISCUIT.id}&from=%2Fadmin%2Fanimals`,
    );
  });
});

describe("filtering and grouping", () => {
  const PASTURE = {
    id: "01ARZ3NDEKTSV4RRFFQ69G5Z01" as Ulid,
    name: "Pasture 3",
    indoor: false,
    active: true,
  };
  const BARN = {
    id: "01ARZ3NDEKTSV4RRFFQ69G5Z02" as Ulid,
    name: "Barn",
    indoor: true,
    active: true,
  };
  const BULL = animal("01ARZ3NDEKTSV4RRFFQ69G5A05", { name: "Duke", sex: "male" });
  const placed = (id: string, animalId: Ulid, zoneId: Ulid) => ({
    id,
    propertyId: PROPERTY,
    animalId,
    zoneId,
    slot: "outside",
    periodFrom: new Date("2026-01-02"),
  });

  beforeEach(() => {
    stored.current = {
      animals: [ROSIE, BULL, SCOUT],
      zones: [PASTURE, BARN],
      // Rosie is on the pasture and shut in the barn tonight; Duke is nowhere.
      zoneAssignments: [
        placed("01ARZ3NDEKTSV4RRFFQ69G5P01", ROSIE.id, PASTURE.id),
        { ...placed("01ARZ3NDEKTSV4RRFFQ69G5P02", ROSIE.id, BARN.id), slot: "inside" },
      ],
      flocks: [],
      flockAdjustments: [],
    };
  });

  it("draws the tiles under the place each animal is in", () => {
    render(<AnimalsScreen propertyId={PROPERTY} />);

    const pasture = screen.getByRole("list", { name: "Pasture 3" });
    expect(within(pasture).getByRole("link", { name: "Rosie 214" })).toBeTruthy();
    const unplaced = screen.getByRole("list", { name: "Not placed" });
    expect(
      within(unplaced)
        .getAllByRole("link")
        .map((tile) => tile.textContent),
    ).toEqual([expect.stringContaining("Duke"), expect.stringContaining("Scout")]);
  });

  it("files one with no pen or pasture under the barn she is in", () => {
    stored.current = {
      ...stored.current,
      zoneAssignments: [
        { ...placed("01ARZ3NDEKTSV4RRFFQ69G5P03", BULL.id, BARN.id), slot: "inside" },
      ],
    };
    render(<AnimalsScreen propertyId={PROPERTY} />);

    expect(within(screen.getByRole("list", { name: "Barn" })).getAllByRole("link")).toHaveLength(1);
    // Asked to group by where, the list still means the outdoor place.
    expect(screen.getByRole("list", { name: "Not placed" })).toBeTruthy();
  });

  it("names both places on a row, and finds her by either", async () => {
    const user = userEvent.setup();
    withMore();
    window.history.replaceState(null, "", "/admin/animals#layout=list");
    render(<AnimalsScreen propertyId={PROPERTY} />);

    expect(screen.getByText(/Pasture 3 · inside Barn/)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /Filter & group/ }));
    await user.selectOptions(screen.getByLabelText("Where"), BARN.id);
    expect(window.location.hash).toBe(`#layout=list&where=${BARN.id}`);
    expect(window.location.search).toBe("");
    const list = screen.getByRole("list", { name: "Animals on this property" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByText("Rosie 214")).toBeTruthy();
  });

  it("narrows by sex, and groups by where with the unplaced last", async () => {
    const user = userEvent.setup();
    withMore();
    window.history.replaceState(null, "", "/admin/animals#layout=list");
    render(<AnimalsScreen propertyId={PROPERTY} />);

    await user.click(screen.getByRole("button", { name: /Filter & group/ }));
    await user.selectOptions(screen.getByLabelText("Sex"), "male");
    await user.selectOptions(screen.getByLabelText("Group by"), "where");

    expect(screen.queryByRole("list", { name: "Pasture 3" })).toBeNull();
    const unplaced = screen.getByRole("list", { name: "Not placed" });
    expect(
      within(unplaced)
        .getAllByRole("listitem")
        .map((row) => row.textContent),
    ).toEqual([expect.stringContaining("Duke"), expect.stringContaining("Scout")]);
    expect(screen.getByText(/Grouped by where/)).toBeTruthy();
  });

  it("opens on a filtered hash, and an old ?-style link lands in the hash once", async () => {
    window.history.replaceState(null, "", `/admin/animals#where=${BARN.id}`);
    render(<AnimalsScreen propertyId={PROPERTY} />);
    const list = screen.getByRole("list", { name: "Pasture 3" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByRole("link", { name: "Rosie 214" })).toBeTruthy();
  });

  it("reads an old ?where= link into the hash and drops it from the query", async () => {
    window.history.replaceState(null, "", `/admin/animals?where=${BARN.id}&sex=female`);
    render(<AnimalsScreen propertyId={PROPERTY} />);
    expect(window.location.search).toBe("");
    expect(window.location.hash).toBe(`#where=${BARN.id}&sex=female`);
    const list = screen.getByRole("list", { name: "Pasture 3" });
    expect(within(list).getByRole("link", { name: "Rosie 214" })).toBeTruthy();
  });

  it("lets a hash that already has the filter win over an old ?-style one", async () => {
    window.history.replaceState(null, "", "/admin/animals?sex=female#sex=male");
    render(<AnimalsScreen propertyId={PROPERTY} />);
    expect(window.location.hash).toBe("#sex=male");
    expect(window.location.search).toBe("");
  });
});
