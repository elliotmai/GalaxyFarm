import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Animal, Ulid } from "@galaxy-farm/core";
import type { ExternalAnimal, SemenInventory } from "@galaxy-farm/module-cattle";

/**
 * Joining a cane to the bull it came from (spec §5.2).
 *
 * `SemenInventory` has carried `sireExternalId` and `sireAnimalId` since it was
 * written and nothing ever set either: the tank took a name typed off the cane
 * and stopped there. So the ancestors brought across from the catalog — the
 * pedigree, the color, the four generations behind him — were unreachable
 * from the straw, and a breeding drawn from it inherited a string.
 *
 * These are about the join, at both ends: made when the cane is entered, and
 * addable afterwards to every cane already in the tank, because that is all of
 * them.
 */

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));
const saved = vi.hoisted(() => ({
  created: [] as { store: string; input: Record<string, unknown> }[],
  updated: [] as { store: string; id: string; patch: Record<string, unknown> }[],
  /** Holds every update until the test lets it land. */
  gate: undefined as Promise<void> | undefined,
  fail: false,
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
  useRecord: (store: string, id: string | undefined) => ({
    record: (stored.current[store] ?? []).find((r) => (r as { id: string }).id === id),
    loading: false,
  }),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: (store: string) => ({
    create: async (input: Record<string, unknown>) => {
      saved.created.push({ store, input });
      return { ok: true, value: { id: "01ARZ3NDEKTSV4RRFFQ69G5F98", ...input } };
    },
    update: async (id: string, patch: Record<string, unknown>) => {
      saved.updated.push({ store, id, patch });
      if (saved.gate !== undefined) await saved.gate;
      if (saved.fail) return { ok: false, error: { kind: "not-found", entity: store, id } };
      return { ok: true, value: { id, ...patch } };
    },
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/cattle/supplies",
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}));

const { CattleSuppliesScreen } =
  await import("../app/(admin)/admin/cattle/supplies/_components/cattle-supplies-screen.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const MONTEGO_ID = "01ARZ3NDEKTSV4RRFFQ69G5E01" as Ulid;
const ORION_ID = "01ARZ3NDEKTSV4RRFFQ69G5A03" as Ulid;
const CANE_ID = "01ARZ3NDEKTSV4RRFFQ69G5S05" as Ulid;

const base = {
  propertyId: PROPERTY,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
};

/** A bull on somebody else's papers, as the catalog import leaves him. */
const MONTEGO = {
  ...base,
  id: MONTEGO_ID,
  name: "ZNT Montego Bay",
  registrations: [{ association: "Maine-Anjou", regNumber: "MA364424" }],
  sex: "male",
} as ExternalAnimal;

const ORION = {
  ...base,
  id: ORION_ID,
  species: "cattle",
  name: "Orion",
  tagNumber: "6003A",
  sex: "male",
  dobIsEstimate: false,
  status: "active",
  ownership: "own",
  safetyLevel: 1,
  photoKeys: [],
} as Animal;

function tree() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <CattleSuppliesScreen propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>
  );
}

function view() {
  return render(tree());
}

const named = (label: string) => new RegExp(`^${label}\\b`);

/** Adding a cane is a side panel, opened from the header. */
async function openAddPanel(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getAllByRole("button", { name: "Add sire" })[0] as HTMLElement);
}

/**
 * Pick a sire in one of the pickers on the screen.
 *
 * `which` because there are two: the panel that adds a cane, and the one a
 * cane already in the tank opens to join it to a sire.
 */
async function pickSire(
  user: ReturnType<typeof userEvent.setup>,
  typed: string,
  option: RegExp,
  which: "form" | "card" = "form",
) {
  const boxes = screen.getAllByRole("combobox", { name: named("Sire") });
  const box = (which === "form" ? boxes[0] : boxes[boxes.length - 1]) as HTMLElement;
  await user.click(box);
  await user.type(box, typed);
  const list = await screen.findByRole("listbox", { name: named("Sire") });
  await user.click(within(list).getByRole("option", { name: option }));
}

async function addStraws(typed: string, option: RegExp) {
  const user = userEvent.setup();
  view();
  await openAddPanel(user);

  await pickSire(user, typed, option);
  await user.type(screen.getByLabelText(named("Straws")), "6");
  await user.click(screen.getByRole("button", { name: "Add to the tank" }));

  return saved.created.filter((write) => write.store === "semenInventory");
}

beforeEach(() => {
  saved.created = [];
  saved.updated = [];
  saved.gate = undefined;
  saved.fail = false;
  stored.current = { animals: [ORION], externalAnimals: [MONTEGO], semenInventory: [] };
});

describe("Adding a cane to the tank", () => {
  it("joins it to an ancestor on file", async () => {
    const written = await addStraws("Montego", /ZNT Montego Bay/);

    expect(written[0]?.input).toMatchObject({
      sireExternalId: MONTEGO_ID,
      sireName: "ZNT Montego Bay",
      strawsOnHand: 6,
    });
  });

  it("joins it to one of our own bulls, collected here", async () => {
    const written = await addStraws("Orion", /^Orion/);

    // Named the way the herd screens name him, tag and all.
    expect(written[0]?.input).toMatchObject({
      sireAnimalId: ORION_ID,
      sireName: "Orion 6003A",
    });
  });

  it("still takes a bull who is on nobody's file, as written on the cane", async () => {
    const written = await addStraws("SULL Red Reward", /not on file/);

    expect(written[0]?.input).toMatchObject({ sireName: "SULL Red Reward", strawsOnHand: 6 });
    expect(written[0]?.input).not.toHaveProperty("sireExternalId");
  });

  it("offers the ancestors rather than making somebody remember the spelling", async () => {
    const user = userEvent.setup();
    view();
    await openAddPanel(user);

    const [box] = screen.getAllByRole("combobox", { name: named("Sire") });
    await user.click(box as HTMLElement);
    const list = await screen.findByRole("listbox", { name: named("Sire") });

    const shown = within(list)
      .getAllByRole("option")
      .map((option) => option.textContent ?? "")
      .join(" · ");
    expect(shown).toContain("ZNT Montego Bay");
    expect(shown).toContain("MA364424");
    expect(shown).toContain("Orion");
  });
});

describe("A cane already in the tank", () => {
  const nameOnly = {
    ...base,
    id: CANE_ID,
    sireName: "ZNT Montego Bay",
    strawsOnHand: 3,
  } as SemenInventory;

  it("says what a name-only cane costs, and joins it up", async () => {
    // Every straw entered before there was a picker is in this state, and
    // deleting the tank to retype it is not a migration path anybody takes.
    stored.current = { ...stored.current, semenInventory: [nameOnly] };
    const user = userEvent.setup();
    view();

    // The row says "Name only" in its second line; the sheet says what that costs.
    expect(screen.getByRole("button", { name: /^ZNT Montego Bay.*Name only/ })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /^ZNT Montego Bay/ }));
    expect(screen.getByText(/cannot be pedigreed/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Join to a sire" }));
    await pickSire(user, "Montego", /ZNT Montego Bay/, "card");
    await user.click(screen.getByRole("button", { name: "Join" }));

    expect(saved.updated).toContainEqual({
      store: "semenInventory",
      id: CANE_ID,
      patch: { sireExternalId: MONTEGO_ID, sireName: "ZNT Montego Bay" },
    });
  });

  it("shows the papers once it is joined, one tap into the row", async () => {
    stored.current = {
      ...stored.current,
      semenInventory: [{ ...nameOnly, sireExternalId: MONTEGO_ID } as SemenInventory],
    };
    const user = userEvent.setup();
    view();

    expect(screen.queryByText(/MA364424/)).toBeNull();
    await user.click(screen.getByRole("button", { name: /^ZNT Montego Bay/ }));
    expect(screen.getByText(/Maine-Anjou MA364424/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Join to a sire" })).toBeNull();
  });
});

describe("The tank list (AI-R4, audit B11)", () => {
  const cane = (n: number, extra: Partial<SemenInventory> = {}) =>
    ({
      ...base,
      id: `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid,
      sireName: `Bull ${n}`,
      strawsOnHand: n,
      ...extra,
    }) as SemenInventory;

  it("is two lines a sire: the name and the count, then where it sits", () => {
    stored.current = {
      ...stored.current,
      semenInventory: [cane(3, { tank: "gold", canister: "5", cane: "AN0228" })],
    };
    view();
    const row = screen.getByRole("button", { name: /^Bull 3/ });
    expect(row.children).toHaveLength(2);
    expect(row.textContent).toContain("3 straws");
    expect(row.lastElementChild?.textContent).toMatch(/canister 5 · cane AN0228$/);
    expect(screen.getByRole("button", { name: "Draw one straw of Bull 3" })).toHaveTextContent(
      "Draw one",
    );
  });

  it("finds a bull once the tank is longer than a glance", async () => {
    stored.current = {
      ...stored.current,
      semenInventory: Array.from({ length: 8 }, (_, index) => cane(index + 1)),
    };
    const user = userEvent.setup();
    view();
    await user.type(screen.getByLabelText("Find a bull"), "bull 7");
    expect(screen.getByRole("button", { name: /^Bull 7/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Bull 2/ })).toBeNull();
  });

  it("finds a cane by the words its row shows", async () => {
    stored.current = {
      ...stored.current,
      semenInventory: Array.from({ length: 8 }, (_, index) =>
        cane(index + 1, index === 4 ? { canister: "5" } : {}),
      ),
    };
    const user = userEvent.setup();
    view();
    await user.type(screen.getByLabelText("Find a bull"), "canister 5");
    expect(screen.getByRole("button", { name: /^Bull 5/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Bull 4/ })).toBeNull();
  });

  it("says none left on the row and keeps the draw for the sheet", async () => {
    stored.current = { ...stored.current, semenInventory: [cane(0)] };
    const user = userEvent.setup();
    view();
    expect(screen.getByRole("button", { name: /^Bull 0.*None left/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Draw one straw of Bull 0" })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Bull 0/ }));
    expect(screen.getByRole("button", { name: "Draw one straw of Bull 0" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("has no search on a short tank, and leaves zero counts out of the subtitle", () => {
    stored.current = { ...stored.current, semenInventory: [cane(2)] };
    view();
    expect(screen.queryByLabelText("Find a bull")).toBeNull();
    expect(screen.queryByText(/0 product|0 protocol/)).toBeNull();
  });
});

describe("Drawing a straw", () => {
  it("is one tap on the row", async () => {
    stored.current = {
      ...stored.current,
      semenInventory: [
        { ...base, id: CANE_ID, sireName: "ZNT Montego Bay", strawsOnHand: 3 } as SemenInventory,
      ],
    };
    const user = userEvent.setup();
    view();

    await user.click(screen.getByRole("button", { name: "Draw one straw of ZNT Montego Bay" }));

    expect(saved.updated).toContainEqual({
      store: "semenInventory",
      id: CANE_ID,
      patch: { strawsOnHand: 2 },
    });
  });

  it("says the new count, and Undo puts the straw back", async () => {
    stored.current = {
      ...stored.current,
      semenInventory: [
        { ...base, id: CANE_ID, sireName: "ZNT Montego Bay", strawsOnHand: 3 } as SemenInventory,
      ],
    };
    const user = userEvent.setup();
    const { rerender } = view();

    await user.click(screen.getByRole("button", { name: "Draw one straw of ZNT Montego Bay" }));
    expect(screen.getByText("1 straw drawn, 2 left")).toBeTruthy();
    // The store now holds what the tap wrote.
    stored.current = {
      ...stored.current,
      semenInventory: [
        { ...base, id: CANE_ID, sireName: "ZNT Montego Bay", strawsOnHand: 2 } as SemenInventory,
      ],
    };
    rerender(tree());

    saved.updated = [];
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(saved.updated).toEqual([
      { store: "semenInventory", id: CANE_ID, patch: { strawsOnHand: 3 } },
    ]);
  });

  it("takes back one straw, and keeps a second draw made before Undo", async () => {
    stored.current = {
      ...stored.current,
      semenInventory: [
        { ...base, id: CANE_ID, sireName: "ZNT Montego Bay", strawsOnHand: 3 } as SemenInventory,
      ],
    };
    const user = userEvent.setup();
    const { rerender } = view();

    await user.click(screen.getByRole("button", { name: "Draw one straw of ZNT Montego Bay" }));
    // Two draws have landed by the time Undo is tapped on the first toast.
    stored.current = {
      ...stored.current,
      semenInventory: [
        { ...base, id: CANE_ID, sireName: "ZNT Montego Bay", strawsOnHand: 1 } as SemenInventory,
      ],
    };
    rerender(tree());

    saved.updated = [];
    await user.click(screen.getAllByRole("button", { name: "Undo" })[0] as HTMLElement);
    expect(saved.updated).toEqual([
      { store: "semenInventory", id: CANE_ID, patch: { strawsOnHand: 2 } },
    ]);
  });

  it("says so when the write does not go through", async () => {
    stored.current = {
      ...stored.current,
      semenInventory: [
        { ...base, id: CANE_ID, sireName: "ZNT Montego Bay", strawsOnHand: 3 } as SemenInventory,
      ],
    };
    saved.fail = true;
    const user = userEvent.setup();
    view();

    await user.click(screen.getByRole("button", { name: "Draw one straw of ZNT Montego Bay" }));
    expect(await screen.findByText("Could not save that")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("ignores a second tap while the first draw is still being written", async () => {
    stored.current = {
      ...stored.current,
      semenInventory: [
        { ...base, id: CANE_ID, sireName: "ZNT Montego Bay", strawsOnHand: 3 } as SemenInventory,
      ],
    };
    let release: () => void = () => undefined;
    saved.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const user = userEvent.setup();
    view();

    const draw = screen.getByRole("button", { name: "Draw one straw of ZNT Montego Bay" });
    await user.click(draw);
    await user.click(draw);
    expect(saved.updated).toHaveLength(1);

    await act(async () => release());
    expect(await screen.findByText("1 straw drawn, 2 left")).toBeTruthy();
  });
});
