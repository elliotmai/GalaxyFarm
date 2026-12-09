import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";

/**
 * The catalog visit ends where it was aimed: at a straw (spec §5.2, §7).
 *
 * The screen's own words are that it is "used at a desk, once, when a straw is
 * being considered" — and it stopped one step short of the straw. The bull and
 * his four generations came across into Ancestors, and the tank was a separate
 * errand on another screen where his name got typed in again by hand. Two
 * records about one bull, joined by a string, and the pedigree just imported
 * unused by the calf that comes of it.
 */

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));
const saved = vi.hoisted(() => ({
  created: [] as { store: string; input: Record<string, unknown> }[],
}));

const NEW_ID = "01ARZ3NDEKTSV4RRFFQ69G5E77";

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
  useRecord: () => ({ record: undefined, loading: false }),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: (store: string) => ({
    create: async (input: Record<string, unknown>) => {
      saved.created.push({ store, input });
      return { ok: true, value: { id: NEW_ID, ...input } };
    },
    update: async () => ({ ok: true, value: {} }),
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/cattle/catalog",
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}));

const { CatalogScreen } =
  await import("../app/(admin)/admin/cattle/catalog/_components/catalog-screen.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;

const BULL = {
  name: "ZNT Montego Bay",
  association: "Maine-Anjou",
  regNumber: "MA364424",
  sex: "male",
  color: "red",
};

/** The crawl, as the two routes answer. */
function serve(animal: Record<string, unknown>) {
  return vi.fn(async (url: string) => ({
    ok: true,
    json: async () =>
      url.includes("/api/registry/search")
        ? { found: [animal], total: 1 }
        : { animal, pedigree: [] },
  })) as unknown as typeof fetch;
}

/** The searches made, leaving out the one-off breed list the screen asks for. */
const searches = (fetcher: typeof fetch): string[] =>
  vi
    .mocked(fetcher)
    .mock.calls.map((call) => String(call[0]))
    .filter((url) => url.includes("/api/registry/search"));

function view() {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <CatalogScreen propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

/** Search, open the bull, and bring him across. */
async function bringAcross(animal: Record<string, unknown> = BULL) {
  const user = userEvent.setup();
  vi.stubGlobal("fetch", serve(animal));
  view();

  await user.type(screen.getByLabelText(/^Name, registration number or tattoo/), "Montego");
  await user.click(screen.getByRole("button", { name: "Search" }));

  // Out of the results list: the name appears again in the panel it opens.
  const results = await screen.findByRole("list", { name: /Catalog search results/ });
  await user.click(within(results).getByRole("button", { name: animal.name as string }));
  await user.click(await screen.findByRole("button", { name: /Bring 1 across/ }));

  return user;
}

beforeEach(() => {
  saved.created = [];
  stored.current = { externalAnimals: [] };
});

describe("Bringing a bull across", () => {
  it("offers him to the tank while the reason for fetching him is fresh", async () => {
    const user = await bringAcross();

    const offer = await screen.findByText(/Straws of him in the tank\?/);
    expect(offer).toBeTruthy();

    await user.clear(screen.getByLabelText(/^Straws/));
    await user.type(screen.getByLabelText(/^Straws/), "8");
    await user.click(screen.getByRole("button", { name: "Add to the tank" }));

    // The reference, not the name: this is what a breeding drawn from the cane
    // inherits, and what pedigrees the calf at calving.
    expect(saved.created.filter((write) => write.store === "semenInventory")).toEqual([
      {
        store: "semenInventory",
        input: { sireExternalId: NEW_ID, sireName: "ZNT Montego Bay", strawsOnHand: 8 },
      },
    ]);
  });

  it("does not offer a cow to the semen tank", async () => {
    await bringAcross({ ...BULL, name: "CMAC Samantha", sex: "female" });

    expect(screen.queryByText(/in the tank\?/)).toBeNull();
  });

  it("takes no for an answer", async () => {
    const user = await bringAcross();

    await user.click(await screen.findByRole("button", { name: "Not now" }));

    expect(screen.queryByText(/in the tank\?/)).toBeNull();
    expect(saved.created.filter((write) => write.store === "semenInventory")).toEqual([]);
  });
});

describe("Arriving from the global search", () => {
  it("searches the words it was handed, once", async () => {
    const fetcher = serve(BULL);
    vi.stubGlobal("fetch", fetcher);
    render(
      <ToastProvider>
        <ConfirmProvider>
          <CatalogScreen propertyId={PROPERTY} actorId={ACTOR} initialText="Montego" />
        </ConfirmProvider>
      </ToastProvider>,
    );

    expect(screen.getByLabelText(/^Name, registration number or tattoo/)).toHaveValue("Montego");
    const results = await screen.findByRole("list", { name: /Catalog search results/ });
    expect(within(results).getByRole("button", { name: BULL.name })).toBeTruthy();
    expect(searches(fetcher)).toHaveLength(1);
    expect(searches(fetcher)[0]).toContain("text=Montego");
  });
});

describe("Searching as you type", () => {
  it("searches the words once typing pauses, with no button pressed", async () => {
    const fetcher = serve(BULL);
    vi.stubGlobal("fetch", fetcher);
    const user = userEvent.setup();
    view();

    await user.type(screen.getByLabelText(/^Name, registration number or tattoo/), "MA364424");

    const results = await screen.findByRole("list", { name: /Catalog search results/ });
    expect(within(results).getByRole("button", { name: BULL.name })).toBeTruthy();
    // One search for the whole number, not one per keystroke.
    expect(searches(fetcher)).toHaveLength(1);
    expect(searches(fetcher)[0]).toContain("text=MA364424");
  });

  it("a Search press is the search: the typing pause does not fire a second one", async () => {
    const fetcher = serve(BULL);
    vi.stubGlobal("fetch", fetcher);
    const user = userEvent.setup();
    view();

    await user.type(screen.getByLabelText(/^Name, registration number or tattoo/), "Montego");
    await user.click(screen.getByRole("button", { name: "Search" }));
    await screen.findByRole("list", { name: /Catalog search results/ });
    // Longer than the typing pause. The debounce must not still be waiting to
    // search again, because that search would clear anything opened meanwhile.
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(searches(fetcher)).toHaveLength(1);
  });

  it("does not search a lone letter", async () => {
    const fetcher = serve(BULL);
    vi.stubGlobal("fetch", fetcher);
    const user = userEvent.setup();
    view();

    await user.type(screen.getByLabelText(/^Name, registration number or tattoo/), "M");
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(searches(fetcher)).toHaveLength(0);
  });

  it("shows more down the same list when there are more", async () => {
    const second = { ...BULL, name: "ZNT Montego Bay II", regNumber: "MA364425" };
    const fetcher = vi.fn(async (url: string) => ({
      ok: true,
      json: async () =>
        url.includes("offset=1") ? { found: [second], total: 2 } : { found: [BULL], total: 2 },
    })) as unknown as typeof fetch;
    vi.stubGlobal("fetch", fetcher);
    const user = userEvent.setup();
    view();

    await user.type(screen.getByLabelText(/^Name, registration number or tattoo/), "Montego");
    await user.click(await screen.findByRole("button", { name: "Show 1 more" }));

    const results = await screen.findByRole("list", { name: /Catalog search results/ });
    expect(await within(results).findByRole("button", { name: second.name })).toBeTruthy();
    expect(within(results).getByRole("button", { name: BULL.name })).toBeTruthy();
  });
});

describe("The breed filter", () => {
  it("lists the breeds the catalog holds, not only the ones the app knew", async () => {
    const fetcher = vi.fn(async (url: string) => ({
      ok: true,
      json: async () =>
        url.includes("/api/registry/breeds")
          ? { breeds: ["Angus", "Limousin", "Simmental"] }
          : { found: [], total: 0 },
    })) as unknown as typeof fetch;
    vi.stubGlobal("fetch", fetcher);
    view();

    const select = screen.getByLabelText("Breed");
    expect(await within(select).findByRole("option", { name: "Simmental" })).toBeTruthy();
    expect(within(select).getByRole("option", { name: "Limousin" })).toBeTruthy();
  });
});

describe("More filters", () => {
  it("offers the same three horns as the cow form, Scurred included", async () => {
    view();
    await userEvent.click(screen.getByRole("button", { name: /More filters/ }));

    const horns = screen.getByRole("group", { name: "Horns" });
    const words = within(horns)
      .getAllByRole("button")
      .map((button) => button.textContent);
    expect(words).toEqual(["Horned", "Scurred", "Polled"]);
  });

  it("browses by filters alone, with nothing typed", async () => {
    const fetcher = serve(BULL);
    vi.stubGlobal("fetch", fetcher);
    const user = userEvent.setup();
    view();

    await user.click(screen.getByRole("button", { name: /More filters/ }));
    await user.selectOptions(screen.getByLabelText("Color"), "Black");
    await user.click(screen.getByRole("button", { name: "Polled" }));
    await user.type(screen.getByLabelText("Born in or after"), "2019");

    await screen.findByRole("list", { name: /Catalog search results/ });
    const last = new URL(searches(fetcher).at(-1) ?? "", "http://x");
    expect(last.searchParams.get("text")).toBeNull();
    expect(last.searchParams.get("color")).toBe("Black");
    expect(last.searchParams.get("horns")).toBe("polled");
    expect(last.searchParams.get("bornFrom")).toBe("2019");
    // A half-typed year is no bound at all, not year 201.
    expect(searches(fetcher).some((url) => url.includes("bornFrom=201&"))).toBe(false);
  });

  it("narrows typed words to clean tests and a breed share", async () => {
    const fetcher = serve(BULL);
    vi.stubGlobal("fetch", fetcher);
    const user = userEvent.setup();
    view();

    await user.type(screen.getByLabelText(/^Name, registration number or tattoo/), "Montego");
    await user.click(screen.getByRole("button", { name: /More filters/ }));
    await user.click(screen.getByRole("button", { name: "Tested free of everything" }));
    await user.selectOptions(screen.getByLabelText("Breed in the composition"), "Maine-Anjou");
    await user.selectOptions(screen.getByLabelText("At least this much"), "75");

    await screen.findByRole("list", { name: /Catalog search results/ });
    await new Promise((resolve) => setTimeout(resolve, 400));
    const last = new URL(searches(fetcher).at(-1) ?? "", "http://x");
    expect(last.searchParams.get("text")).toBe("Montego");
    expect(last.searchParams.get("clean")).toBe("1");
    expect(last.searchParams.get("breed")).toBe("Maine-Anjou");
    expect(last.searchParams.get("percent")).toBe("75");
    // The button says how many are on, so a folded panel still shows it is narrowing.
    expect(screen.getByRole("button", { name: /More filters 2/ })).toBeTruthy();
  });

  it("clears every filter with Clear", async () => {
    vi.stubGlobal("fetch", serve(BULL));
    const user = userEvent.setup();
    view();

    await user.click(screen.getByRole("button", { name: /More filters/ }));
    await user.click(screen.getByRole("button", { name: "Horned" }));
    await user.click(await screen.findByRole("button", { name: "Clear" }));

    expect(screen.getByRole("button", { name: "Horned" }).getAttribute("aria-pressed")).toBe(
      "false",
    );
  });
});
