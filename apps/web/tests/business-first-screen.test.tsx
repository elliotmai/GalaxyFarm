import { act, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

/**
 * The Business first screen (audit B4).
 *
 * The four doors sit under the title as links; below them only what needs
 * attention; the set-up sections live in Settings, Devices. What is asserted
 * here is what a person sees first. The server reads are handed over as
 * promises, so each test says which ones have landed.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FA1" as Ulid;

const world = vi.hoisted(() => ({
  group: { loading: false } as Record<string, unknown>,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined }),
}));

vi.mock("@/app/(admin)/admin/cattle/group/_components/use-group", () => ({
  useGroup: () => world.group,
}));
vi.mock("@/app/(admin)/admin/business/_components/money-list", () => ({ MoneyList: () => null }));
// The board's imports reach the auth server modules, which a jsdom suite cannot load.
vi.mock("@/app/(breeder)/breeder/_actions", () => ({}));

const { BusinessScreen } =
  await import("../app/(admin)/admin/business/_components/business-screen.js");

type Business = Parameters<typeof BusinessScreen>[0];

/** A promise React has already seen settle, so it renders in the same pass. */
const landed = <T,>(value: T) =>
  Object.assign(Promise.resolve(value), { status: "fulfilled" as const, value });
const out = <T,>() => new Promise<T>(() => undefined);
const quiet = (overrides: Partial<Business> = {}) => (
  <BusinessScreen
    propertyId={PROPERTY}
    actorId={ACTOR}
    fallbackTimeZone="America/Chicago"
    requests={landed({ ok: true as const, value: { toContact: 0, ready: 0 } })}
    office={landed({
      ok: true as const,
      value: {
        timeZone: "America/Chicago",
        data: { tank: [], straws: 0, movements: [], groups: [] },
      },
    })}
    notes={landed({ ok: true as const, value: { timeZone: "America/Chicago", data: [] } })}
    showString={landed({
      ok: true as const,
      value: { onProgram: 0, customers: 0, running: 0, stepsToday: 0, doneToday: 0 },
    })}
    {...overrides}
  />
);

const decemberGroup = () => {
  const group = {
    id: "01ARZ3NDEKTSV4RRFFQ69G5FG1" as Ulid,
    propertyId: PROPERTY,
    name: "December group",
    startsOn: new Date(),
    animalIds: [],
  };
  return {
    loading: false,
    group,
    contacts: [],
    facts: { group, dropOffs: [], animals: [], steps: [], heats: [], breedings: [], calvings: [] },
  };
};

const doors = () => screen.getByRole("navigation", { name: "Business sections" });
/** The folded part, found by its summary: the page header has a details of its own. */
const folded = () =>
  screen.getByText("The group, the show string, the money and the board").closest("details");
const attention = () => screen.getByRole("region", { name: "Needs attention" });

describe("the five doors", () => {
  it("are real links, in the order Customers, ZNT, GLXY, Eggs, Tanks, under the title", () => {
    world.group = decemberGroup();
    render(quiet());

    const links = within(doors()).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/admin/customers",
      "/admin/cattle/group",
      "/admin/glxy",
      "/admin/eggs",
      "/admin/cattle/supplies",
    ]);
    expect(links.map((link) => link.querySelector("span")?.textContent)).toEqual([
      "Customers",
      "ZNT",
      "GLXY",
      "Eggs",
      "Tanks",
    ]);
  });

  it("come before anything that needs attention", () => {
    world.group = decemberGroup();
    render(quiet({ requests: landed({ ok: true as const, value: { toContact: 3, ready: 0 } }) }));

    const position = doors().compareDocumentPosition(attention());
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("are drawn while every server read is still out", () => {
    world.group = decemberGroup();
    render(quiet({ requests: out(), office: out(), notes: out(), showString: out() }));

    expect(within(doors()).getByRole("link", { name: /Customers/ })).toBeInTheDocument();
    expect(within(doors()).getByRole("link", { name: /Tanks/ })).toBeInTheDocument();
  });
});

describe("the first screen when nothing needs attention", () => {
  it("shows no tile that reads zero", () => {
    world.group = decemberGroup();
    render(quiet());

    expect(within(attention()).queryByText("To get in touch with")).not.toBeInTheDocument();
    expect(within(attention()).queryByText("Ready for a group")).not.toBeInTheDocument();
  });

  it("shows the asks that need a call, with their count", () => {
    world.group = decemberGroup();
    render(quiet({ requests: landed({ ok: true as const, value: { toContact: 3, ready: 0 } }) }));

    expect(within(attention()).getByText("3")).toBeInTheDocument();
    expect(within(attention()).getByText("New asks to call")).toBeInTheDocument();
  });

  it("does not carry the set-up sections", () => {
    world.group = decemberGroup();
    render(quiet());

    expect(screen.queryByText("A link for Dad's phone")).not.toBeInTheDocument();
    expect(screen.queryByText("The office tablet")).not.toBeInTheDocument();
    expect(screen.queryByText(/Pair it like a barn screen/)).not.toBeInTheDocument();
  });
});

describe("the one line that points to Settings, Devices", () => {
  it("appears when the device read says no barn or office screen is paired", () => {
    world.group = decemberGroup();
    render(quiet({ screens: landed({ ok: true as const, value: 0 }) }));

    const link = within(attention()).getByRole("link", { name: "Set one up in Settings, Devices" });
    expect(link).toHaveAttribute("href", "/admin/settings/devices");
  });

  it("is absent when a screen is paired", () => {
    world.group = decemberGroup();
    render(quiet({ screens: landed({ ok: true as const, value: 2 }) }));

    expect(screen.queryByText(/Set one up in Settings, Devices/)).not.toBeInTheDocument();
  });

  it("is absent when the read failed, because it would claim nothing is paired", () => {
    world.group = decemberGroup();
    render(quiet({ screens: landed({ ok: false as const }) }));

    expect(screen.queryByText(/Set one up in Settings, Devices/)).not.toBeInTheDocument();
  });
});

describe("a failed read", () => {
  it("opens the folded part, so its message is not behind a closed panel", async () => {
    world.group = decemberGroup();
    render(quiet({ requests: landed({ ok: false as const }) }));

    // The page learns of the failure in a promise callback; let it land inside act.
    await act(async () => undefined);
    expect(folded()).toHaveAttribute("open");
    expect(screen.getByText("Could not load the requests")).toBeInTheDocument();
  });

  it("leaves the folded part closed when every read worked", () => {
    world.group = decemberGroup();
    render(quiet());

    expect(folded()).not.toHaveAttribute("open");
  });
});
