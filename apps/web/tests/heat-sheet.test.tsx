import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

/**
 * Tapping a tag opens her choices in a sheet, on the owner's Heats tab and on
 * Dad's link (audit A1, G1, G2, G3). They used to be drawn under the last row
 * of the grid, a screen and a half below the tap, with the confirmation at the
 * top of the page. What is asserted: the choices are in a dialog titled with
 * the cow, the confirmation is a toast with Undo, and Undo takes the heat back.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const COW = "01ARZ3NDEKTSV4RRFFQ69G5FC1" as Ulid;
const HEAT = "01ARZ3NDEKTSV4RRFFQ69G5FH1" as Ulid;

const calls = vi.hoisted(() => ({
  logged: [] as { animalId: string; standing: boolean }[],
  undone: [] as string[],
  refreshed: 0,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: () => {
      calls.refreshed += 1;
    },
  }),
}));
vi.mock("@/app/(breeder)/breeder/_actions", () => ({
  logHeat: async (input: { animalId: string; standing: boolean }) => {
    calls.logged.push(input);
    return { ok: true, id: HEAT };
  },
  undoHeat: async (input: { heatId: string }) => {
    calls.undone.push(input.heatId);
    return { ok: true };
  },
  markBred: async () => ({ ok: true }),
  planBull: async () => ({ ok: true }),
  tickFeeding: async () => ({ ok: true }),
}));

const { ToastProvider } = await import("@galaxy-farm/ui");
const { BreederScreen } = await import("../app/(breeder)/breeder/_components/breeder-screen.js");
const { HeatsPanel } = await import("../app/(admin)/admin/cattle/group/_components/heats-panel.js");

type View = Parameters<typeof BreederScreen>[0]["view"];

const view = {
  group: { name: "December group", startsOn: new Date(), phase: "heat_watch", day: 8 },
  needsBred: [],
  watch: [],
  cows: [
    {
      id: COW,
      tag: "18",
      label: "Waller 18",
      tile: { name: undefined, tagNumber: "18", tagColor: undefined },
      ours: false,
      owner: "Bob Waller",
      done: false,
    },
  ],
  visits: [],
  feedings: [],
  tank: [],
} as unknown as View;

beforeEach(() => {
  calls.logged.length = 0;
  calls.undone.length = 0;
  // jsdom has no dialog methods; the sheet only needs them to exist.
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

describe("Dad's link", () => {
  const page = () =>
    render(
      <ToastProvider>
        <BreederScreen view={view} unavailable={false} />
      </ToastProvider>,
    );

  it("puts the shots and pick-ups due above the breeding, each with its cows", () => {
    render(
      <ToastProvider>
        <BreederScreen
          view={
            {
              ...view,
              catches: [
                {
                  key: "cidr_in+gnrh_1",
                  label: "CIDR in and GnRH",
                  late: true,
                  cows: [{ id: COW, label: "Waller 18", tile: { tagNumber: "18" } }],
                },
                { key: "pickup", label: "Pick up", late: false, cows: [] },
              ],
            } as unknown as View
          }
          unavailable={false}
        />
      </ToastProvider>,
    );
    const shots = screen.getByRole("region", { name: /CIDR in and GnRH/ });
    expect(shots.textContent).toContain("late");
    expect(within(shots).getByText("Waller 18")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Pick up" })).toBeTruthy();
  });

  it("calls her by one name on her row, under her owner's heading", async () => {
    page();
    const row = await screen.findByRole("button", { name: "Waller 18" });

    // The owner is the heading over the bunch, and is not repeated on the row.
    expect(screen.getByRole("heading", { name: /Bob Waller/ })).toBeTruthy();
    expect(within(row).queryByText("Bob Waller")).toBeNull();
    expect(within(row).getByText("Waller 18")).toBeTruthy();
  });

  it("opens her choices in a sheet titled with her name", async () => {
    page();
    await userEvent.click(await screen.findByRole("button", { name: "Waller 18" }));

    const sheet = screen.getByRole("dialog", { name: "Waller 18" });
    for (const choice of ["Seen standing", "Heat patch rubbed", "Bred her", "Plan her bull"]) {
      expect(within(sheet).getByRole("button", { name: choice })).toBeTruthy();
    }
  });

  it("confirms a heat in a toast with Undo, and Undo takes it back", async () => {
    page();
    await userEvent.click(await screen.findByRole("button", { name: "Waller 18" }));
    await userEvent.click(screen.getByRole("button", { name: "Seen standing" }));

    expect(calls.logged).toEqual([{ animalId: COW, standing: true }]);
    expect(await screen.findByText("Waller 18: standing heat logged")).toBeTruthy();
    // The sheet has closed, so the page (and her "Breed at" card) is back.
    expect(screen.queryByRole("dialog")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(calls.undone).toEqual([HEAT]);
    expect(await screen.findByText("Taken back")).toBeTruthy();
  });

  it("keeps the group on screen when a later read fails", async () => {
    // Each write reads the page again; one of those reads running out of time
    // must not take her row away.
    const { rerender } = page();
    await screen.findByRole("button", { name: "Waller 18" });

    rerender(
      <ToastProvider>
        <BreederScreen view={{ ...view, group: undefined, cows: [] } as View} unavailable />
      </ToastProvider>,
    );

    expect(screen.getByText("Could not read the group again")).toBeTruthy();
    expect(screen.queryByText("Could not load the group")).toBeNull();
    expect(screen.getByRole("button", { name: "Waller 18" })).toBeTruthy();
  });

  it("says so when the group could not be read and there is nothing from before", async () => {
    render(
      <ToastProvider>
        <BreederScreen view={view} unavailable />
      </ToastProvider>,
    );
    expect(await screen.findByText("Could not load the group")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Waller 18" })).toBeNull();
  });

  it("says nothing about feeding when none is set up", async () => {
    page();
    await screen.findByRole("button", { name: "Waller 18" });
    expect(screen.queryByRole("heading", { name: "Feed" })).toBeNull();
  });
});

describe("the owner's Heats tab", () => {
  const cow = {
    id: COW,
    propertyId: PROPERTY,
    species: "cattle",
    sex: "female",
    status: "active",
    ownership: "own",
    name: "Andromeda",
    tagNumber: "6001A",
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const group = {
    id: "01ARZ3NDEKTSV4RRFFQ69G5FG1" as Ulid,
    propertyId: PROPERTY,
    name: "December group",
    startsOn: new Date(),
    animalIds: [COW],
  };
  const facts = {
    group,
    dropOffs: [],
    animals: [cow],
    steps: [],
    heats: [],
    breedings: [],
    calvings: [],
  };
  const logHeat = vi.fn(async () => ({ ok: true, value: { id: HEAT } }));
  const api = {
    tank: [],
    contacts: [],
    animals: [cow],
    plannedFor: () => undefined,
    logHeat,
    undoHeat: vi.fn(async () => ({ ok: true })),
    markBred: vi.fn(),
    undoBred: vi.fn(),
  };

  it("opens the choices in a sheet when a tag is tapped, and logs from it", async () => {
    render(
      <ToastProvider>
        <HeatsPanel api={api as never} facts={facts as never} />
      </ToastProvider>,
    );

    const tile = screen.getByRole("button", { name: /6001A/ });
    await userEvent.click(tile);
    // No "Picked" row is added to the tile: it made the whole row jump.
    expect(within(tile).queryByText("Picked")).toBeNull();

    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByRole("heading").textContent).toContain("6001A");
    await userEvent.click(within(sheet).getByRole("button", { name: "Seen standing" }));

    expect(logHeat).toHaveBeenCalledWith(COW, expect.any(Date), "standing");
    expect(await screen.findByText(/standing heat logged/)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
