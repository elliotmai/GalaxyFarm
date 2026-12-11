import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

/**
 * A server read that failed is not an empty list (audit A19, A13).
 *
 * Settings > Devices said "No screens yet" with five screens on file, and
 * Business said "No group running" while one ran, because a read that timed
 * out and a read that found nothing both arrive as no rows. What is asserted
 * here: a failed read says it failed, offers "Try again", keeps what was on
 * screen, and prints no sentence that is only true of a read that worked.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FA1" as Ulid;

const world = vi.hoisted(() => ({
  refreshed: 0,
  group: { loading: false } as Record<string, unknown>,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: () => {
      world.refreshed += 1;
    },
  }),
}));
vi.mock("@/app/(admin)/admin/settings/_components/device-actions", () => ({}));
vi.mock("@/app/(breeder)/breeder/_actions", () => ({}));
vi.mock("@/app/(admin)/admin/cattle/group/_components/use-group", () => ({
  useGroup: () => world.group,
}));
vi.mock("@/app/(admin)/admin/business/_components/money-list", () => ({ MoneyList: () => null }));
vi.mock("@/app/(admin)/admin/cattle/group/_components/breeder-link-section", () => ({
  BreederLinkSection: () => null,
}));

const { ToastProvider, ConfirmProvider } = await import("@galaxy-farm/ui");
const { DevicesScreen } =
  await import("../app/(admin)/admin/settings/_components/devices-screen.js");
const { BusinessScreen } =
  await import("../app/(admin)/admin/business/_components/business-screen.js");

type Device = Parameters<typeof DevicesScreen>[0]["devices"][number];
type Business = Parameters<typeof BusinessScreen>[0];

const barnTv = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5FD1" as Ulid,
  propertyId: PROPERTY,
  createdAt: new Date("2026-06-01T08:00:00Z"),
  updatedAt: new Date("2026-06-01T08:00:00Z"),
  name: "Barn TV",
  pairedAt: new Date("2026-06-01T08:05:00Z"),
} as Device;

const devices = (props: { devices: readonly Device[]; unavailable?: boolean }) => (
  <ToastProvider>
    <ConfirmProvider>
      <DevicesScreen propertyId={PROPERTY} deleted={[]} pinSet={false} {...props} />
    </ConfirmProvider>
  </ToastProvider>
);

describe("Settings > Devices when the database cannot be reached", () => {
  it("says so once, offers Try again, and does not claim there are no screens", async () => {
    world.refreshed = 0;
    render(devices({ devices: [], unavailable: true }));

    expect(screen.getByText("Could not load the barn screens")).toBeTruthy();
    expect(screen.queryByText("No screens yet")).toBeNull();
    // "Set a PIN" would say none is set.
    expect(screen.queryByLabelText("Set a PIN")).toBeNull();

    const add = screen.getByRole("button", { name: "Add screen" });
    expect(add).toHaveProperty("disabled", true);
    const reason = document.getElementById(add.getAttribute("aria-describedby") ?? "");
    expect(reason?.textContent).toContain("Adding a screen is off until they load.");

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(world.refreshed).toBe(1);
  });

  it("keeps the screens that were listed when a refresh fails", () => {
    const { rerender } = render(devices({ devices: [barnTv] }));
    rerender(devices({ devices: [], unavailable: true }));

    expect(screen.getByText("Barn TV")).toBeTruthy();
    expect(screen.getByText(/Could not refresh the barn screens/)).toBeTruthy();
    expect(screen.queryByText("No screens yet")).toBeNull();
  });

  it("still says there are none after a read that worked and found none", () => {
    render(devices({ devices: [] }));
    expect(screen.getByText("No screens yet")).toBeTruthy();
    expect(screen.queryByText(/Could not/)).toBeNull();
  });
});

/** A promise React has already seen settle, so it renders in the same pass. */
const landed = <T,>(value: T) =>
  Object.assign(Promise.resolve(value), { status: "fulfilled" as const, value });
const failed = () => landed({ ok: false as const });
const out = <T,>() => new Promise<T>(() => undefined);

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

const business = (reads: Partial<Business> = {}) => (
  <BusinessScreen
    propertyId={PROPERTY}
    actorId={ACTOR}
    fallbackTimeZone="America/Chicago"
    requests={failed()}
    office={failed()}
    notes={failed()}
    showString={failed()}
    {...reads}
  />
);

describe("Business", () => {
  it("draws the group from this device before any server read has landed", () => {
    world.group = decemberGroup();
    render(business({ requests: out(), office: out(), notes: out(), showString: out() }));

    expect(screen.getByRole("heading", { name: "December group" })).toBeTruthy();
    expect(screen.getByText("In the running group")).toBeTruthy();
    // Each server panel holds its place and says it is loading.
    expect(screen.getByText("Loading the show string…")).toBeTruthy();
    expect(screen.getByText("Loading the board…")).toBeTruthy();
  });

  it("states nothing it cannot know when every server read fails", () => {
    world.group = decemberGroup();
    render(business());

    expect(screen.getByRole("heading", { name: "December group" })).toBeTruthy();
    for (const untrue of [
      "No group running",
      /No group is running/,
      /No calves on the program/,
      /Nobody due in or out/,
      "Nothing on the board.",
      "New asks to call",
    ]) {
      expect(screen.queryByText(untrue)).toBeNull();
    }
    for (const what of ["the show string", "the requests", "who is due in and out", "the board"]) {
      expect(screen.getByText(`Could not load ${what}`)).toBeTruthy();
    }
    expect(screen.getAllByRole("button", { name: "Try again" })).toHaveLength(4);
    // The two headline counts are dashes, not zeros.
    expect(screen.getAllByText("Could not load")).toHaveLength(2);
  });

  it("does not say no group is running while the device is still reading", () => {
    world.group = { loading: true, group: undefined, facts: undefined, contacts: [] };
    render(business());

    expect(screen.getByText("Reading the group…")).toBeTruthy();
    expect(screen.queryByText("No group running")).toBeNull();
    expect(screen.queryByText(/No group is running/)).toBeNull();
  });

  it("says no group is running once the device has read and holds none", () => {
    world.group = { loading: false, group: undefined, facts: undefined, contacts: [] };
    render(business());

    expect(screen.getByText("No group running")).toBeTruthy();
    expect(screen.getByText(/No group is running/)).toBeTruthy();
  });

  it("draws what the server sent once it lands", () => {
    world.group = decemberGroup();
    render(
      business({
        requests: landed({ ok: true as const, value: { toContact: 3, ready: 1 } }),
        office: landed({
          ok: true as const,
          value: {
            timeZone: "America/Chicago",
            data: { tank: [], straws: 0, movements: [], groups: [] },
          },
        }),
        notes: landed({ ok: true as const, value: { timeZone: "America/Chicago", data: [] } }),
        showString: landed({
          ok: true as const,
          value: { onProgram: 0, customers: 0, running: 0, stepsToday: 0, doneToday: 0 },
        }),
      }),
    );

    expect(screen.getByText("New asks to call")).toBeTruthy();
    expect(screen.getAllByText("3")).toHaveLength(2);
    expect(screen.getByText(/Nobody due in or out/)).toBeTruthy();
    expect(screen.getByText(/No calves on the program/)).toBeTruthy();
    expect(screen.getByText("Nothing on the board.")).toBeTruthy();
    expect(screen.queryByText(/Could not/)).toBeNull();
  });
});
