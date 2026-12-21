import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect, useState, type ReactNode } from "react";

import type { Animal, Ulid, Zone, ZoneAssignment } from "@galaxy-farm/core";

/**
 * ＋ Log (the v2 Log flow).
 *
 * Two things matter here. The query contract other screens link with —
 * `?kind=` skips step 1, `?animals=` preselects step 2 and skips it when a
 * kind came too — and that a run of animals writes one record each, through
 * the same store the owning screen writes to.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const ROSIE = "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid;
const PEARL = "01ARZ3NDEKTSV4RRFFQ69G5A02" as Ulid;
const BLUE = "01ARZ3NDEKTSV4RRFFQ69G5A03" as Ulid;
const REX = "01ARZ3NDEKTSV4RRFFQ69G5A04" as Ulid;
const PEN = "01ARZ3NDEKTSV4RRFFQ69G5Z01" as Ulid;

const stored = vi.hoisted(() => ({
  current: {} as Record<string, readonly unknown[]>,
  /** Stores still waiting for their first read. */
  loading: [] as string[],
  writes: [] as { store: string; op: string; value: Record<string, unknown> }[],
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({
    records: stored.current[store] ?? [],
    loading: stored.loading.includes(store),
  }),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: (store: string) => ({
    create: async (input: Record<string, unknown>) => {
      stored.writes.push({ store, op: "create", value: input });
      return { ok: true, value: input };
    },
    update: async (id: string, patch: Record<string, unknown>) => {
      stored.writes.push({ store, op: "update", value: { id, ...patch } });
      return { ok: true, value: { id, ...patch } };
    },
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

vi.mock("@/lib/photos/use-photos", () => ({
  useAttachPhotos: () => ({
    busy: false,
    problem: undefined,
    attach: async () => {},
    clearProblem: () => {},
  }),
}));

/** Next keeps useSearchParams in step with the address, Back and history calls included. */
const ADDRESS_MOVED = "test:address-moved";

function useAddressParams() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const moved = () => setTick((tick) => tick + 1);
    window.addEventListener("popstate", moved);
    window.addEventListener(ADDRESS_MOVED, moved);
    return () => {
      window.removeEventListener("popstate", moved);
      window.removeEventListener(ADDRESS_MOVED, moved);
    };
  }, []);
  return new URLSearchParams(window.location.search);
}

vi.mock("next/navigation", () => ({
  useSearchParams: () => useAddressParams(),
}));

// jsdom does not announce pushState or replaceState, so the test does.
const realPush = window.history.pushState.bind(window.history);
const realReplace = window.history.replaceState.bind(window.history);
window.history.pushState = (state, unused, url) => {
  realPush(state, unused, url);
  window.dispatchEvent(new Event(ADDRESS_MOVED));
};
window.history.replaceState = (state, unused, url) => {
  realReplace(state, unused, url);
  window.dispatchEvent(new Event(ADDRESS_MOVED));
};

/** Opens the Log at this query, as if the person had typed the address. */
function openAt(query: string) {
  realReplace(null, "", query === "" ? "/admin/log" : `/admin/log?${query}`);
}

const { ToastProvider, ConfirmProvider } = await import("@galaxy-farm/ui");
const { LogFlow } = await import("../app/(admin)/admin/log/_components/log-flow.js");
const { eligible, logHref, returnTo, startFrom } =
  await import("../app/(admin)/admin/log/_components/log-kinds.js");

function animal(id: Ulid, name: string, extra: Partial<Animal> = {}): Animal {
  return {
    id,
    propertyId: PROPERTY,
    createdAt: new Date("2025-01-01"),
    updatedAt: new Date("2025-01-01"),
    species: "cattle",
    name,
    sex: "female",
    dob: new Date("2020-03-01"),
    dobIsEstimate: false,
    status: "active",
    ownership: "own",
    safetyLevel: 1,
    photoKeys: [],
    ...extra,
  } as Animal;
}

const HERD = [
  animal(ROSIE, "Rosie"),
  animal(PEARL, "Pearl"),
  animal(BLUE, "Blue", { sex: "steer" }),
  animal(REX, "Rex", { species: "dog", sex: "male" }),
];

const CALVING_PEN = {
  id: PEN,
  propertyId: PROPERTY,
  name: "Calving pen",
  indoor: false,
  active: true,
  resting: false,
} as unknown as Zone;

function placed(animalId: Ulid, n: number): ZoneAssignment {
  return {
    id: `01ARZ3NDEKTSV4RRFFQ69G5Q0${n}` as Ulid,
    propertyId: PROPERTY,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    animalId,
    zoneId: PEN,
    slot: "outside",
    periodFrom: new Date("2026-01-01"),
  } as ZoneAssignment;
}

function view() {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <LogFlow propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  stored.current = {
    animals: HERD,
    zones: [CALVING_PEN],
    zoneAssignments: [placed(ROSIE, 1), placed(PEARL, 2)],
  };
  openAt("");
  stored.loading = [];
  stored.writes = [];
  // The menu's "Recent" row is kept on the device; one test's tap is not the next one's history.
  window.localStorage.clear();
});

describe("who step: customers' cattle and empty lists (audit A5, A17)", () => {
  const OWNER = "01ARZ3NDEKTSV4RRFFQ69G5C01" as Ulid;
  const BOARDER = "01ARZ3NDEKTSV4RRFFQ69G5C02" as Ulid;

  beforeEach(() => {
    stored.current = {
      ...stored.current,
      animals: [
        ...HERD,
        animal(BOARDER, "Dolly", {
          tagNumber: "52",
          ownership: "client",
          ownerId: OWNER,
          status: "boarding",
        }),
      ],
      contacts: [{ id: OWNER, propertyId: PROPERTY, name: "Pat Lindqvist" }],
    };
  });

  it("sends a customer's cow typed under Heat to her breeding group, not to Nobody matches", async () => {
    const user = userEvent.setup();
    view();
    await user.click(screen.getByRole("button", { name: /Heat/ }));

    const list = screen.getByRole("list", { name: "Animals" });
    expect(within(list).queryByRole("link")).toBeNull();

    await user.type(screen.getByRole("searchbox"), "Lindqvist");
    expect(screen.queryByText(/Nobody matches/)).toBeNull();
    const row = within(screen.getByRole("list", { name: "Animals" })).getByRole("link");
    expect(row).toHaveAttribute("href", `/admin/cattle/group#heats&cow=${BOARDER}`);
    expect(row).toHaveTextContent("Log her heat in the breeding group");
  });

  it("lists a customer's cattle for a treatment, under the owner's name", async () => {
    const user = userEvent.setup();
    view();
    await user.click(screen.getByRole("button", { name: /Treatment/ }));

    const rows = within(screen.getByRole("list", { name: "Animals" })).getAllByRole("listitem");
    // Ours first; her owner's name heads the last bunch.
    expect(rows.at(-1)).toHaveTextContent("Pat Lindqvist");
    expect(rows[0]).not.toHaveTextContent("Pat Lindqvist");
  });

  it("says why when nobody fits the kind", async () => {
    const user = userEvent.setup();
    view();
    await user.click(screen.getByRole("button", { name: /Fertility test/ }));

    expect(
      screen.getByText("No bulls on the place. A fertility test is for a bull."),
    ).toBeInTheDocument();
  });
});

describe("who can be moved", () => {
  it("moves dogs and cats too — a guardian dog with the flock, barn cats in the barn", () => {
    const dog = animal(REX, "Rex", { species: "dog", sex: "male" });
    expect(eligible("move", dog)).toBe(true);
    expect(eligible("move", animal(REX, "Tom", { species: "cat" }))).toBe(true);
    // Still nobody who has left the place.
    expect(eligible("move", { ...dog, status: "sold" } as Animal)).toBe(false);
  });
});

describe("where the log flow opens", () => {
  it("starts at step 1 with nothing asked", () => {
    expect(startFrom({ kind: null, animals: null }, HERD)).toEqual({
      kind: undefined,
      animalIds: [],
      step: 1,
    });
  });

  it("skips step 1 for a kind, and step 2 too when animals came with it", () => {
    expect(startFrom({ kind: "treatment", animals: null }, HERD).step).toBe(2);
    expect(startFrom({ kind: "treatment", animals: `${ROSIE},${PEARL}` }, HERD)).toEqual({
      kind: "treatment",
      animalIds: [ROSIE, PEARL],
      step: 3,
    });
  });

  it("drops animals that cannot take the kind, and asks who when none are left", () => {
    expect(startFrom({ kind: "heat", animals: `${BLUE},${ROSIE}` }, HERD).animalIds).toEqual([
      ROSIE,
    ]);
    expect(startFrom({ kind: "heat", animals: BLUE }, HERD)).toMatchObject({
      animalIds: [],
      step: 2,
    });
  });

  it("keeps one cow for a calving, and needs no animals for eggs", () => {
    expect(startFrom({ kind: "calving", animals: `${ROSIE},${PEARL}` }, HERD).animalIds).toEqual([
      ROSIE,
    ]);
    expect(startFrom({ kind: "eggs", animals: null }, HERD).step).toBe(3);
  });

  it("preselects animals without a kind, and ignores a kind it does not know", () => {
    expect(startFrom({ kind: "dance", animals: ROSIE }, HERD)).toEqual({
      kind: undefined,
      animalIds: [ROSIE],
      step: 1,
    });
  });
});

describe("where the log flow closes to", () => {
  it("goes back to the admin page it came from", () => {
    expect(returnTo("/admin/cattle/andromeda")).toBe("/admin/cattle/andromeda");
    expect(returnTo("/admin/feed?tab=shed")).toBe("/admin/feed?tab=shed");
    expect(returnTo(null)).toBe("/admin");
  });

  it("never leaves the admin, and never loops back into the Log", () => {
    for (const from of [
      "https://example.com",
      "//example.com",
      "/admin//example.com",
      "/\\example.com",
      "/administer",
      "/kiosk",
      "/admin/log",
      "/admin/log?kind=weight",
    ]) {
      expect(returnTo(from)).toBe("/admin");
    }
  });

  it("carries the page into the Log's address", () => {
    expect(logHref({ kind: "weight", animals: [ROSIE], from: "/admin/cattle/andromeda" })).toBe(
      `/admin/log?kind=weight&animals=${ROSIE}&from=%2Fadmin%2Fcattle%2Fandromeda`,
    );
    expect(logHref({ from: "/admin" })).toBe("/admin/log");
    expect(logHref({ from: "/admin/log" })).toBe("/admin/log");
  });
});

describe("the log flow", () => {
  it("closes back to the page it was opened from, before and after saving", async () => {
    const user = userEvent.setup();
    openAt(`kind=weight&animals=${ROSIE}&from=%2Fadmin%2Fcattle%2Fandromeda`);
    view();

    expect(screen.getByRole("link", { name: "Close" }).getAttribute("href")).toBe(
      "/admin/cattle/andromeda",
    );
    await user.type(screen.getByLabelText(/Weight of Rosie/), "1180");
    await user.click(screen.getByRole("button", { name: /^Save/ }));
    expect(screen.getByRole("link", { name: "Done" }).getAttribute("href")).toBe(
      "/admin/cattle/andromeda",
    );
  });

  it("goes what → who → details → saved, one treatment per animal", async () => {
    const user = userEvent.setup();
    view();

    expect(screen.getByRole("heading", { name: "Log what?" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Treatment/ }));

    // Every species: the dog's shot is logged here too (audit A17). The pen is a quick group.
    const list = screen.getByRole("list", { name: "Animals" });
    expect(within(list).getByText("Rex")).toBeTruthy();
    expect(within(list).getByText("Blue")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /Whole Calving pen/ }));
    await user.click(screen.getByRole("button", { name: "Next · 2 animals" }));

    expect(screen.getByText("For Rosie, Pearl")).toBeTruthy();
    // A treatment has to say what was given (audit A16).
    await user.type(screen.getByLabelText(/^Product/), "Blackleg 7-way");
    await user.click(screen.getByRole("button", { name: "Save for 2 animals" }));

    const treatments = stored.writes.filter((write) => write.store === "healthRecords");
    expect(treatments.map((write) => write.value["animalId"]).sort()).toEqual(
      [ROSIE, PEARL].sort(),
    );
    expect(screen.getByRole("heading", { name: "Saved for 2 animals" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Done" }).getAttribute("href")).toBe("/admin");
  });

  it("opens on the details when linked with a kind and animals", async () => {
    const user = userEvent.setup();
    openAt(`kind=weight&animals=${ROSIE},${PEARL}`);
    view();

    expect(screen.getByText("Step 3 of 3")).toBeTruthy();
    await user.type(screen.getByLabelText("Weight of Rosie (lb)"), "1180");
    await user.type(screen.getByLabelText("Weight of Pearl (lb)"), "1225");
    await user.click(screen.getByRole("button", { name: "Save for 2 animals" }));

    const weights = stored.writes.filter((write) => write.store === "weightRecords");
    expect(weights.map((write) => [write.value["animalId"], write.value["weightLb"]])).toEqual([
      [ROSIE, 1180],
      [PEARL, 1225],
    ]);
  });

  it("goes back to who from the details, keeping the choice", async () => {
    const user = userEvent.setup();
    openAt(`kind=note&animals=${ROSIE}`);
    view();

    await user.click(screen.getByRole("button", { name: "Back" }));
    const rosie = within(screen.getByRole("list", { name: "Animals" })).getByRole("button", {
      name: /Rosie/,
    });
    expect(rosie.getAttribute("aria-pressed")).toBe("true");
  });

  it("allows only one cow for a calving", async () => {
    const user = userEvent.setup();
    openAt("kind=calving");
    view();

    const list = screen.getByRole("list", { name: "Animals" });
    await user.click(within(list).getByRole("button", { name: /Rosie/ }));
    await user.click(within(list).getByRole("button", { name: /Pearl/ }));

    expect(within(list).getByRole("button", { name: /Pearl/ }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(within(list).getByRole("button", { name: /Rosie/ }).getAttribute("aria-pressed")).toBe(
      "false",
    );
    // Steers are not offered for a calving at all.
    expect(within(list).queryByText("Blue")).toBeNull();
    expect(screen.getByRole("button", { name: "Next · 1 animal" })).toBeTruthy();
  });

  it("moves a run of animals through moveToZone, one assignment each", async () => {
    const user = userEvent.setup();
    const NORTH = "01ARZ3NDEKTSV4RRFFQ69G5Z02" as Ulid;
    stored.current = {
      ...stored.current,
      zones: [CALVING_PEN, { ...CALVING_PEN, id: NORTH, name: "North trap" } as unknown as Zone],
    };
    openAt(`kind=move&animals=${ROSIE},${PEARL}`);
    view();

    await user.click(screen.getByRole("button", { name: /North trap/ }));
    await user.click(screen.getByRole("button", { name: "Move 2 animals" }));

    const writes = stored.writes.filter((write) => write.store === "zoneAssignments");
    // Each closes her calving-pen row and opens a North trap one.
    expect(writes.filter((write) => write.op === "update")).toHaveLength(2);
    expect(
      writes.filter((write) => write.op === "create").map((write) => write.value["zoneId"]),
    ).toEqual([NORTH, NORTH]);
  });

  it("puts her in the barn without touching her pasture, and None takes her out", async () => {
    const user = userEvent.setup();
    const BARN = "01ARZ3NDEKTSV4RRFFQ69G5Z03" as Ulid;
    const barn = { ...CALVING_PEN, id: BARN, name: "Barn", indoor: true } as unknown as Zone;
    stored.current = { ...stored.current, zones: [CALVING_PEN, barn] };
    openAt(`kind=move&animals=${ROSIE}`);
    const first = view();

    // Her pasture is marked as where she is now; picking the barn leaves it alone.
    const places = screen.getByRole("list", { name: "Places" });
    expect(within(places).getByRole("button", { name: /Calving pen/ })).toHaveTextContent(
      "now here",
    );
    await user.click(within(places).getByRole("button", { name: /Barn/ }));
    await user.click(screen.getByRole("button", { name: "Move 1 animal" }));

    let writes = stored.writes.filter((write) => write.store === "zoneAssignments");
    expect(writes.filter((write) => write.op === "update")).toHaveLength(0);
    expect(writes.filter((write) => write.op === "create")).toEqual([
      expect.objectContaining({ value: expect.objectContaining({ zoneId: BARN, slot: "inside" }) }),
    ]);

    // Now in the barn: None closes that row and leaves the pasture open.
    first.unmount();
    openAt(`kind=move&animals=${ROSIE}`);
    stored.writes = [];
    stored.current = {
      ...stored.current,
      zoneAssignments: [
        placed(ROSIE, 1),
        { ...placed(ROSIE, 3), zoneId: BARN, slot: "inside" } as ZoneAssignment,
      ],
    };
    view();
    expect(
      within(screen.getByRole("list", { name: "Places" })).getByRole("button", { name: /Barn/ }),
    ).toHaveTextContent("now here");
    await user.click(screen.getByRole("button", { name: /Not in a stall/ }));
    await user.click(screen.getByRole("button", { name: "Move 1 animal" }));

    writes = stored.writes.filter((write) => write.store === "zoneAssignments");
    expect(writes.map((write) => write.op)).toEqual(["update"]);
  });

  it("will not move to the place she is already in, and says what to do", async () => {
    const user = userEvent.setup();
    const BARN = "01ARZ3NDEKTSV4RRFFQ69G5Z03" as Ulid;
    stored.current = {
      ...stored.current,
      zones: [CALVING_PEN, { ...CALVING_PEN, id: BARN, name: "Barn", indoor: true } as Zone],
    };
    openAt(`kind=move&animals=${ROSIE}`);
    view();

    const move = screen.getByRole("button", { name: "Move 1 animal" });
    expect(move).toBeDisabled();
    expect(move).toHaveAccessibleDescription("Pick a new place");

    // Picking the pen she is in is not a new place either.
    await user.click(screen.getByRole("button", { name: /Calving pen/ }));
    expect(move).toBeDisabled();

    // She is not in the barn, so "Not in a stall" would change nothing.
    await user.click(screen.getByRole("button", { name: /Not in a stall/ }));
    expect(move).toBeDisabled();

    await user.click(screen.getByRole("button", { name: /Barn/ }));
    expect(move).toBeEnabled();
    expect(move).not.toHaveAccessibleDescription("Pick a new place");
  });

  it("lists every place as one list, with the one picked ticked in words", async () => {
    const user = userEvent.setup();
    openAt(`kind=move&animals=${ROSIE},${PEARL}`);
    view();

    const places = screen.getByRole("list", { name: "Places" });
    const calving = within(places).getByRole("button", { name: /Calving pen/ });
    expect(calving).toHaveAttribute("aria-pressed", "false");
    // Two animals have no single "now", so nothing is marked as where they are.
    expect(calving).not.toHaveTextContent("now here");

    await user.click(calving);
    expect(calving).toHaveAttribute("aria-pressed", "true");
    expect(calving).toHaveTextContent("Pasture or pen");
  });

  it("does not say there are no pens while the places are still loading", () => {
    stored.loading = ["zones"];
    openAt(`kind=move&animals=${ROSIE}`);
    view();
    expect(screen.queryByText(/No inside pens yet/)).toBeNull();
    expect(screen.queryByText(/No pastures yet/)).toBeNull();
  });

  it("says there are no inside pens once the places have loaded with none", () => {
    openAt(`kind=move&animals=${ROSIE}`);
    view();
    expect(screen.getByText(/No inside pens yet/)).toBeInTheDocument();
  });

  it("logs eggs with no animals step", async () => {
    const user = userEvent.setup();
    openAt("kind=eggs");
    view();

    await user.click(screen.getByRole("button", { name: "Add 12" }));
    await user.click(screen.getByRole("button", { name: "Save 12 eggs" }));

    expect(stored.writes.find((write) => write.store === "eggLogs")?.value["total"]).toBe(12);
    expect(screen.getByRole("heading", { name: "12 eggs saved" })).toBeTruthy();
  });

  it("opens on the egg count Ask heard, to check and save (look K6)", () => {
    openAt("kind=eggs&step=3&count=9");
    view();
    expect(screen.getByRole("button", { name: "Save 9 eggs" })).toBeEnabled();
  });

  it("caps a count in the address that no basket holds", () => {
    openAt("kind=eggs&step=3&count=99999999999999999999");
    view();
    expect(screen.getByRole("button", { name: "Save 9999 eggs" })).toBeEnabled();
  });

  it("drops the count Ask heard on Back, so the next Eggs opens empty", async () => {
    const user = userEvent.setup();
    openAt("kind=eggs&step=3&count=9");
    view();
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(window.location.search).not.toContain("count");
    await user.click(screen.getByRole("button", { name: /^Eggs/ }));
    expect(screen.getByRole("button", { name: "Save 0 eggs" })).toBeDisabled();
  });

  it("drops a move's place on Back to Log what, so the next Move picks its own", async () => {
    const user = userEvent.setup();
    openAt(`kind=move&animals=${ROSIE}&to=01ARZ3NDEKTSV4RRFFQ69G5Z01&step=2`);
    view();
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(window.location.search).not.toContain("to=");
  });

  it("opens on the weight Ask heard, kept because the address carries its step", async () => {
    window.sessionStorage.setItem(
      "gf:log-draft:weight.values",
      JSON.stringify({ [ROSIE]: "1240" }),
    );
    openAt(`kind=weight&animals=${ROSIE}&step=3`);
    view();
    await waitFor(() => expect(screen.getByDisplayValue("1240")).toBeInTheDocument());
    window.sessionStorage.clear();
  });
});

describe("weight details (audit B10)", () => {
  it("focuses the first weight on open, and takes a decimal keypad", () => {
    openAt(`kind=weight&animals=${ROSIE},${PEARL}`);
    view();

    const first = screen.getByLabelText("Weight of Rosie (lb)");
    expect(first).toHaveFocus();
    expect(first).toHaveAttribute("inputmode", "decimal");
  });

  it("keeps the context under More, and saves the usual one when nothing is changed", async () => {
    const user = userEvent.setup();
    openAt(`kind=weight&animals=${ROSIE}`);
    view();

    expect(screen.queryByLabelText("When in her life")).toBeNull();
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByLabelText("When in her life")).toHaveValue("other");

    await user.type(screen.getByLabelText("Weight of Rosie (lb)"), "1180");
    await user.click(screen.getByRole("button", { name: "Save for 1 animal" }));
    expect(stored.writes.find((write) => write.store === "weightRecords")?.value["context"]).toBe(
      "other",
    );
  });
});

describe("the page behind the Log (audit A24)", () => {
  function shellAround(flow: ReactNode) {
    return render(
      <ToastProvider>
        <ConfirmProvider>
          <div data-surface="admin">
            <aside>
              <button type="button">Settings</button>
            </aside>
            <main>{flow}</main>
            <nav aria-label="Rooms">
              <a href="/admin">Today</a>
            </nav>
            <div aria-live="polite" aria-label="Notifications">
              <button type="button">Undo</button>
            </div>
          </div>
        </ConfirmProvider>
      </ToastProvider>,
    );
  }

  it("makes the top bar and the tabs inert while the Log is open, and gives them back after", () => {
    openAt("kind=eggs");
    const { unmount } = shellAround(<LogFlow propertyId={PROPERTY} actorId={ACTOR} />);

    const settings = screen.getByRole("button", { name: "Settings" });
    const today = screen.getByRole("link", { name: "Today" });
    expect(settings.closest("[inert]")).not.toBeNull();
    expect(today.closest("[inert]")).not.toBeNull();
    // The Log itself stays live: its Close link is what the person needs.
    expect(screen.getByRole("link", { name: "Close" }).closest("[inert]")).toBeNull();
    // A toast's Undo is still tappable: the stack is a live region, not the page.
    expect(screen.getByRole("button", { name: "Undo" }).closest("[inert]")).toBeNull();

    unmount();
    expect(document.querySelector("[inert]")).toBeNull();
  });
});

describe("the address holds the place (audit J3)", () => {
  it("picking a kind pushes an address that says the kind and the step", async () => {
    const user = userEvent.setup();
    openAt("");
    view();
    const push = vi.spyOn(window.history, "pushState");

    await user.click(screen.getByRole("button", { name: /Treatment/ }));
    expect(push).toHaveBeenLastCalledWith(null, "", "/admin/log?kind=treatment&step=2");
    expect(window.location.search).toBe("?kind=treatment&step=2");
    push.mockRestore();
  });

  it("opens on step 3 with the linked animal when the address says so", () => {
    openAt(`kind=weight&step=3&animals=${ROSIE}`);
    view();

    expect(screen.getByText("Step 3 of 3")).toBeTruthy();
    expect(screen.getByLabelText("Weight of Rosie (lb)")).toBeTruthy();
  });

  it("repairs a step 3 with no kind to step 1, and a step 3 with nobody to step 2", () => {
    openAt(`step=3&animals=${ROSIE}`);
    const first = view();
    expect(screen.getByRole("heading", { name: "Log what?" })).toBeTruthy();
    first.unmount();

    openAt("kind=weight&step=3");
    view();
    expect(screen.getByText("Step 2 of 3")).toBeTruthy();
  });

  it("drops an animal that is not in the herd rather than trusting the address", () => {
    openAt(`kind=weight&step=3&animals=01ARZ3NDEKTSV4RRFFQ69G5ZZZ`);
    view();
    expect(screen.getByText("Step 2 of 3")).toBeTruthy();
  });

  it("goes from step 3 to step 2 on Back, with the same animals still picked", async () => {
    const user = userEvent.setup();
    openAt("");
    view();

    await user.click(screen.getByRole("button", { name: /Weight/ }));
    await user.click(
      within(screen.getByRole("list", { name: "Animals" })).getByRole("button", { name: /Rosie/ }),
    );
    await user.click(screen.getByRole("button", { name: "Next · 1 animal" }));
    expect(screen.getByText("Step 3 of 3")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(screen.getByText("Step 2 of 3")).toBeTruthy());
    const rosie = within(screen.getByRole("list", { name: "Animals" })).getByRole("button", {
      name: /Rosie/,
    });
    expect(rosie).toHaveAttribute("aria-pressed", "true");
  });

  it("follows the browser Back button from step 3 to step 2, then to step 1", async () => {
    const user = userEvent.setup();
    openAt("");
    view();

    await user.click(screen.getByRole("button", { name: /Weight/ }));
    await user.click(
      within(screen.getByRole("list", { name: "Animals" })).getByRole("button", { name: /Rosie/ }),
    );
    await user.click(screen.getByRole("button", { name: "Next · 1 animal" }));
    expect(screen.getByText("Step 3 of 3")).toBeTruthy();

    window.history.back();
    await waitFor(() => expect(screen.getByText("Step 2 of 3")).toBeTruthy());
    expect(
      within(screen.getByRole("list", { name: "Animals" })).getByRole("button", { name: /Rosie/ }),
    ).toHaveAttribute("aria-pressed", "true");

    window.history.back();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Log what?" })).toBeTruthy());
  });

  it("leaves the address without a step once saved, so a refresh does not reopen the form", async () => {
    const user = userEvent.setup();
    openAt("kind=eggs");
    view();

    await user.click(screen.getByRole("button", { name: "Add 12" }));
    await user.click(screen.getByRole("button", { name: "Save 12 eggs" }));
    expect(screen.getByRole("heading", { name: "12 eggs saved" })).toBeTruthy();
    expect(window.location.search).toBe("");
  });

  it("writes the step into an address that came without one, so a refresh is not a new entry", async () => {
    // A cow's page links to the Log with a kind and no step.
    openAt("kind=eggs");
    view();
    await waitFor(() => expect(window.location.search).toBe("?kind=eggs&step=3"));
  });

  it("leaves the Log on Back from Saved, not a step of what was just saved", async () => {
    const user = userEvent.setup();
    realReplace(null, "", "/admin");
    realPush(null, "", "/admin/log");
    view();

    await user.click(screen.getByRole("button", { name: /^Eggs/ }));
    await user.click(screen.getByRole("button", { name: "Add 12" }));
    await user.click(screen.getByRole("button", { name: "Save 12 eggs" }));
    // The save steps back over its own step and forgets the entry there.
    await waitFor(() => expect(window.location.search).toBe(""));
    expect(screen.getByRole("heading", { name: "12 eggs saved" })).toBeTruthy();

    window.history.back();
    await waitFor(() => expect(window.location.pathname).toBe("/admin"));
  });
});
