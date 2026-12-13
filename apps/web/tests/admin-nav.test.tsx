import { render, screen, within } from "@testing-library/react";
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
const { SectionStrip } = await import("../app/(admin)/_components/section-strip.js");
const { BackLink } = await import("../app/(admin)/_components/back-link.js");
const { barDestinationFor } = await import("../app/(admin)/_components/nav-groups.js");

/**
 * The four rooms, as rendered (spec §7, §8; Eli, 2026-12-01).
 *
 * `nav-reachability.test.ts` proves the data still reaches every route. This
 * proves the components put it on screen: four tabs that never change, Log
 * and Settings in the bars rather than floating, one row of a section's own
 * tabs, and an Up link to the page above.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;

function at(route: string) {
  pathname.current = route;
}

const lit = (nav: HTMLElement) =>
  within(nav)
    .getAllByRole("link")
    .filter((link) => link.getAttribute("aria-current") === "page");

function renderNav() {
  return render(
    <ToastProvider>
      <AdminNav propertyId={PROPERTY} farmName="Flying Double M" />
    </ToastProvider>,
  );
}

describe("AdminNav", () => {
  it("shows the four rooms, Log and Settings, and nothing else", () => {
    at("/admin");
    renderNav();

    const nav = screen.getByRole("navigation", { name: "Admin sections" });
    for (const label of ["Today", "Animals", "Places", "Business", "Settings"]) {
      expect(within(nav).getAllByRole("link", { name: new RegExp(label) }).length).toBeGreaterThan(
        0,
      );
    }
    expect(within(nav).getAllByRole("link", { name: /Log/ }).length).toBeGreaterThan(0);

    // The views of a section are not in the rail.
    expect(within(nav).queryByRole("link", { name: "Calving" })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: "More" })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: "Home" })).not.toBeInTheDocument();
  });

  it("marks the room a page sits in", () => {
    at("/admin/cattle/calving");
    renderNav();
    const current = lit(screen.getByRole("navigation", { name: "Admin sections" }));
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAccessibleName(/Animals/);
  });

  it("marks Settings, and no room, on the gear's pages", () => {
    at("/admin/settings/trash");
    renderNav();
    const current = lit(screen.getByRole("navigation", { name: "Admin sections" }));
    expect(current.length).toBeGreaterThan(0);
    for (const link of current) expect(link).toHaveAccessibleName(/Settings/);
  });

  it("offers the kiosk boards in the rail, not in the phone's bar (Eli, 2026-12-03)", () => {
    at("/admin");
    renderNav();
    const nav = screen.getByRole("navigation", { name: "Admin sections" });
    const kiosks = within(nav).getByRole("link", { name: "Kiosks" });
    expect(kiosks.getAttribute("href")).toBe("/kiosk");
    // It sits in the rail's column, which a phone never shows.
    expect(kiosks.closest(".hidden.md\\:flex")).not.toBeNull();
  });

  it("opens Log knowing the page to close back to", () => {
    at("/admin/feed");
    renderNav();
    const log = within(screen.getByRole("navigation", { name: "Admin sections" })).getAllByRole(
      "link",
      { name: /Log/ },
    )[0];
    expect(log?.getAttribute("href")).toBe("/admin/log?from=%2Fadmin%2Ffeed");
  });
});

describe("BottomTabs", () => {
  it("is Today, Animals, Places and Log, with nothing raised over the page", () => {
    at("/admin");
    render(<BottomTabs />);
    const names = within(screen.getByRole("navigation", { name: "Main" }))
      .getAllByRole("link")
      .map((link) => link.textContent);
    expect(names).toEqual(["Today", "Animals", "Places", "Log"]);
  });

  it("lights Places inside one of its sections", () => {
    at("/admin/garden/harvest");
    render(<BottomTabs />);
    const current = lit(screen.getByRole("navigation", { name: "Main" }));
    expect(current.map((link) => link.textContent)).toEqual(["Places"]);
  });
});

describe("SectionStrip", () => {
  it("gives cattle the five herd tabs, and the chosen tab's views as pills", () => {
    at("/admin/cattle/calving");
    render(<SectionStrip />);

    const tabs = screen.getByRole("navigation", { name: "Cattle tabs" });
    expect(
      within(tabs)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Herd", "Breeding", "Health", "Feed", "Buy & sell"]);
    expect(lit(tabs).map((link) => link.textContent)).toEqual(["Breeding"]);

    const views = screen.getByRole("navigation", { name: "Breeding views" });
    for (const label of [
      "Plan matings",
      "Calving",
      "Genetic goals",
      "Pedigrees",
      "Breed registry",
    ]) {
      expect(within(views).getByRole("link", { name: label })).toBeInTheDocument();
    }
    expect(within(views).queryByRole("link", { name: "Weights" })).not.toBeInTheDocument();
  });

  it("never draws a row of sibling sections above a section's own tabs", () => {
    at("/admin/garden/plantings");
    render(<SectionStrip />);
    const strips = screen.getAllByRole("navigation");
    expect(strips).toHaveLength(1);
    expect(
      within(strips[0]!)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Today", "Plantings", "Seeds", "Harvest", "Layout"]);
  });

  it("lights the tab that is open, and only that one", () => {
    at("/admin/horses/pens");
    render(<SectionStrip />);
    const current = lit(screen.getByRole("navigation", { name: "Horses tabs" }));
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAccessibleName("Pens");
  });

  it("draws no strip on a record's own page, or on a room of cards", () => {
    for (const route of [
      "/admin/cattle/01ARZ3NDEKTSV4RRFFQ69G5FAV",
      "/admin/animals",
      "/admin/farm",
    ]) {
      at(route);
      const { container, unmount } = render(<SectionStrip />);
      expect(container, route).toBeEmptyDOMElement();
      unmount();
    }
  });

  it("gives Today its calendar as a tab", () => {
    at("/admin/calendar");
    render(<SectionStrip />);
    const tabs = screen.getByRole("navigation", { name: "Today tabs" });
    expect(lit(tabs).map((link) => link.textContent)).toEqual(["Calendar"]);
  });

  it("files Chores under Today, not under the gear", () => {
    at("/admin/chores");
    render(<SectionStrip />);
    const tabs = screen.getByRole("navigation", { name: "Today tabs" });
    expect(
      within(tabs)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Today", "Chores", "Calendar"]);
    expect(lit(tabs).map((link) => link.textContent)).toEqual(["Chores"]);
    expect(barDestinationFor("/admin/chores")?.label).toBe("Today");
  });

  it("draws one level one way: tabs underlined, views as pills", () => {
    at("/admin/cattle/calving");
    const cattle = render(<SectionStrip />);
    const groups = screen.getByRole("navigation", { name: "Cattle tabs" }).className;
    const views = screen.getByRole("navigation", { name: "Breeding views" }).className;
    cattle.unmount();

    at("/admin/feed");
    render(<SectionStrip />);
    const feed = screen.getByRole("navigation", { name: "Feed & supplies tabs" }).className;

    expect(groups).toBe(feed);
    expect(views).not.toBe(feed);
  });

  it("gives Business › Breeding only its service tabs: groups, the log and his blank sheets", () => {
    at("/admin/cattle/breeding");
    render(<SectionStrip />);
    const tabs = screen.getByRole("navigation", { name: "Breeding tabs" });
    expect(
      within(tabs)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Breeding groups", "Breeding log", "Blank sheets"]);
    expect(lit(tabs).map((link) => link.textContent)).toEqual(["Breeding log"]);
  });
});

describe("BackLink", () => {
  it("names the page above, however you got here", () => {
    at("/admin/cattle/health");
    render(<BackLink />);
    const up = screen.getByRole("link", { name: /Animals/ });
    expect(up).toHaveAttribute("href", "/admin/animals");
  });

  it("is absent on a room's own page", () => {
    at("/admin/business");
    const { container } = render(<BackLink />);
    expect(container).toBeEmptyDOMElement();
  });
});
