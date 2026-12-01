import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";
import { ToastProvider } from "@galaxy-farm/ui";

const pathname = vi.hoisted(() => ({ current: "/admin" }));

vi.mock("next/navigation", () => ({
  usePathname: () => pathname.current,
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
  // The badge reads the status; everything else reads the store and the
  // controls, which is the whole reason those are two contexts.
  useSyncEngine: () => ({
    store: undefined,
    syncNow: async () => {},
    retryStuck: async () => {},
  }),
}));

const { AdminNav, BottomTabs } = await import("../app/(admin)/_components/admin-nav.js");
const { default: MorePage } = await import("../app/(admin)/admin/more/page.js");
const { SectionStrip } = await import("../app/(admin)/_components/section-strip.js");

/**
 * The restructure, as rendered (spec §7, §8 v0.9).
 *
 * `nav-reachability.test.ts` proves the data still reaches every route. This
 * proves the two components actually put it on screen — that the rail is short,
 * that the views which used to be sidebar rows appear as tabs on the screen
 * they belong to, and that exactly one thing is marked current.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;

function at(route: string) {
  pathname.current = route;
}

describe("AdminNav", () => {
  it("shows four tabs and Log, not fifty-five links", () => {
    at("/admin");
    render(
      <ToastProvider>
        <AdminNav propertyId={PROPERTY} farmName="Flying Double M" />
      </ToastProvider>,
    );

    const nav = screen.getByRole("navigation", { name: "Admin sections" });
    for (const label of ["Today", "Home", "Business", "More", "Log"]) {
      expect(within(nav).getByRole("link", { name: new RegExp(label) })).toBeInTheDocument();
    }

    // The views that used to sit in the sidebar are not in it any more.
    expect(within(nav).queryByRole("link", { name: "Breeding" })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: "Calving" })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: "Contacts" })).not.toBeInTheDocument();
  });

  it("puts what used to be the utility rail on the More page", () => {
    render(<MorePage />);

    for (const label of ["Reports", "Housesitter", "Settings", "Calendar"]) {
      expect(screen.getByRole("link", { name: new RegExp(label) })).toBeInTheDocument();
    }
  });

  it("marks exactly one destination as current", () => {
    at("/admin/cattle/calving");
    render(
      <ToastProvider>
        <AdminNav propertyId={PROPERTY} farmName="Flying Double M" />
      </ToastProvider>,
    );

    const nav = screen.getByRole("navigation", { name: "Admin sections" });
    const current = within(nav)
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");

    expect(current).toHaveLength(1);
    // Our herd's pages sit under Home (Animals and Farm both do).
    expect(current[0]).toHaveAccessibleName(/Home/);
  });

  it("lights More for a page reached from it", () => {
    at("/admin/settings/trash");
    render(<BottomTabs />);

    const tabs = screen.getByRole("navigation", { name: "Main" });
    const current = within(tabs)
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAccessibleName(/More/);
  });

  it("puts Log in the middle of the phone's tab bar", () => {
    at("/admin");
    render(<BottomTabs />);

    const names = within(screen.getByRole("navigation", { name: "Main" }))
      .getAllByRole("link")
      .map((link) => link.getAttribute("aria-label") ?? link.textContent);
    expect(names).toEqual(["Today", "Home", "Log something", "Business", "More"]);
  });

  it("opens Log knowing the page to close back to", () => {
    at("/admin/feed");
    render(<BottomTabs />);

    expect(screen.getByRole("link", { name: "Log something" }).getAttribute("href")).toBe(
      "/admin/log?from=%2Fadmin%2Ffeed",
    );
  });
});

describe("SectionStrip", () => {
  it("puts the cattle views on the cattle screen, as four groups", () => {
    at("/admin/cattle/calving");
    render(<SectionStrip />);

    const groups = screen.getByRole("navigation", { name: "Cattle views" });
    for (const label of ["Herd", "Breeding", "Health", "Sales"]) {
      expect(within(groups).getByRole("link", { name: label })).toBeInTheDocument();
    }

    // The chosen group's own views, and only those.
    const views = screen.getByRole("navigation", { name: "Breeding views" });
    for (const label of ["Calving", "Ancestors", "Catalog"]) {
      expect(within(views).getByRole("link", { name: label })).toBeInTheDocument();
    }
    expect(within(views).queryByRole("link", { name: "Weights" })).not.toBeInTheDocument();
  });

  it("leaves the species to the page title, and shows the species' own tools", () => {
    // Every animal page switches species from its title (decision 45), so the
    // strip above it is that species' tools alone.
    at("/admin/horses");
    render(<SectionStrip />);

    expect(screen.queryByRole("navigation", { name: "Animals sections" })).not.toBeInTheDocument();
    const tools = screen.getByRole("navigation", { name: "Horses views" });
    for (const label of ["Horses", "Pens", "Feeding", "Breeding"]) {
      expect(within(tools).getByRole("link", { name: label })).toBeInTheDocument();
    }
  });

  it("drops the species strip inside cattle, whose groups say where you are", () => {
    at("/admin/cattle/calving");
    render(<SectionStrip />);

    expect(screen.queryByRole("navigation", { name: "Animals sections" })).not.toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Cattle views" })).toBeInTheDocument();
  });
  it("lights the tool that is open, and only that one", () => {
    at("/admin/horses/pens");
    render(<SectionStrip />);

    const tools = screen.getByRole("navigation", { name: "Horses views" });
    const lit = within(tools)
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");

    expect(lit).toHaveLength(1);
    expect(lit[0]).toHaveAccessibleName("Pens");
  });
  it("draws no strips on an animal's own page, which has its own way back", () => {
    at("/admin/cattle/01ARZ3NDEKTSV4RRFFQ69G5FAV");
    const { container } = render(<SectionStrip />);
    expect(container).toBeEmptyDOMElement();
  });
  it("lights a single-level section with no views under it", () => {
    at("/admin/supplies");
    render(<SectionStrip />);

    const sections = screen.getByRole("navigation", { name: "Farm sections" });
    const lit = within(sections)
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");

    expect(lit).toHaveLength(1);
    expect(lit[0]).toHaveAccessibleName("Supplies");
  });

  it("marks the view being looked at, not merely its prefix", () => {
    at("/admin/cattle/calving");
    render(<SectionStrip />);

    const views = screen.getByRole("navigation", { name: "Cattle views" });
    const current = within(views)
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");

    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAccessibleName("Breeding");
  });

  it("draws no strip on the Animals landing, which has its own chips", () => {
    at("/admin/animals");
    const { container } = render(<SectionStrip />);
    expect(container).toBeEmptyDOMElement();
  });

  it("draws one level of navigation one way, wherever it appears", () => {
    // Cattle's groups and Farm's sections are the same level — the parts of a
    // destination — so they wear the same underline. They used to differ, and
    // Cattle's top row looked like the in-page tabs further down the screen.
    at("/admin/cattle/calving");
    const cattle = render(<SectionStrip />);
    const groups = screen.getByRole("navigation", { name: "Cattle views" }).className;
    const views = screen.getByRole("navigation", { name: "Breeding views" }).className;
    cattle.unmount();

    at("/admin/feed");
    render(<SectionStrip />);
    const sections = screen.getByRole("navigation", { name: "Farm sections" }).className;

    expect(groups).toBe(sections);
    // The level below is pills, never a second underline.
    expect(views).not.toBe(sections);
  });

  it("shows nothing where there is no choice to make", () => {
    // A destination with one section and no sub-views has no strip to draw;
    // a single tab is chrome pretending to be navigation.
    at("/admin/calendar");
    const { container } = render(<SectionStrip />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("SectionStrip on a phone", () => {
  it("is one row: where you are, as a switch, and that place's own views", async () => {
    at("/admin/garden/plantings");
    render(<SectionStrip />);

    const row = screen.getByRole("navigation", { name: "Where you are" });
    // Garden, not whichever sections happened to fit on screen.
    const here = within(row).getByRole("button", { name: /Garden — switch within Farm/ });
    for (const label of ["Plantings", "What to grow", "Layout", "Harvest"]) {
      expect(within(row).getByRole("link", { name: label })).toBeInTheDocument();
    }

    // Every sibling at once, in a sheet, the current one marked.
    await userEvent.click(here);
    const sheet = within(screen.getByRole("navigation", { name: "Switch within Farm" }));
    for (const label of ["Feed", "Pastures and water", "Map", "Supplies", "Equipment", "Garden"]) {
      expect(sheet.getByRole("link", { name: label })).toBeInTheDocument();
    }
    expect(sheet.getByRole("link", { name: "Garden" })).toHaveAttribute("aria-current", "page");
  });
});

describe("the Breeding page", () => {
  it("is one Business section with Season, Plans, Long term and Log tabs", () => {
    at("/admin/cattle/breeding");
    render(<SectionStrip />);

    const tabs = screen.getByRole("navigation", { name: /Breeding/ });
    for (const label of ["Season", "Plans", "Long term", "Log"]) {
      expect(within(tabs).getByRole("link", { name: label })).toBeInTheDocument();
    }
    const current = within(tabs)
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual(["Log"]);
  });
});
