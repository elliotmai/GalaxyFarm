import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

/**
 * A new device shows that it is getting ready, not empty states and wrong
 * counts, until its first full pull has landed (audit A14).
 */

const state = vi.hoisted(() => ({
  engine: {} as Record<string, unknown>,
  status: {} as Record<string, unknown>,
  pathname: "/admin",
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
}));

vi.mock("@/app/_components/sync-provider", () => ({
  useSyncEngine: () => state.engine,
  useSyncStatus: () => state.status,
}));

vi.mock("@/lib/local/store", () => ({ LOCAL_STORES: ["zones", "animals"] }));

const { FirstSyncGate } = await import("../app/(admin)/_components/first-sync-gate.js");

function fakeStore(counts: Record<string, number>) {
  return {
    db: {
      table: (name: string) => ({ count: async () => counts[name] ?? 0 }),
    },
  };
}

function setSync({
  caughtUp,
  store = fakeStore({}),
  offline = false,
  problem,
}: {
  caughtUp: boolean;
  store?: unknown;
  offline?: boolean;
  problem?: string;
}) {
  state.engine = { store, caughtUp, syncNow: async () => {}, retryStuck: async () => {} };
  state.status = { syncing: false, offline, problem, pending: 0, stuck: 0 };
}

describe("the first sync gate", () => {
  it("lets Settings through, so a person can still sign out", async () => {
    setSync({ caughtUp: false });
    state.pathname = "/admin/settings";
    render(
      <FirstSyncGate>
        <p>Sign out</p>
      </FirstSyncGate>,
    );
    expect(await screen.findByText("Sign out")).toBeTruthy();
    expect(screen.queryByText("Getting this device ready")).toBeNull();
    state.pathname = "/admin";
  });

  it("draws the page when this device has already caught up", async () => {
    setSync({ caughtUp: true });
    render(
      <FirstSyncGate>
        <p>Your herd</p>
      </FirstSyncGate>,
    );
    expect(await screen.findByText("Your herd")).toBeTruthy();
    expect(screen.queryByText("Getting this device ready")).toBeNull();
  });

  it("stands in for the page until the first pull has landed", async () => {
    setSync({ caughtUp: false, store: fakeStore({ zones: 3100, animals: 0 }) });
    render(
      <FirstSyncGate>
        <p>Add your first zone</p>
      </FirstSyncGate>,
    );
    expect(await screen.findByText("Getting this device ready")).toBeTruthy();
    expect(screen.queryByText("Add your first zone")).toBeNull();
  });

  it("counts the records on the device, from the record tables", async () => {
    setSync({ caughtUp: false, store: fakeStore({ zones: 3000, animals: 100 }) });
    render(
      <FirstSyncGate>
        <p>Your herd</p>
      </FirstSyncGate>,
    );
    expect(await screen.findByText("3,100 records so far.")).toBeTruthy();
  });

  it("says there is no signal, with a way to try again", async () => {
    setSync({ caughtUp: false, offline: true });
    render(
      <FirstSyncGate>
        <p>Your herd</p>
      </FirstSyncGate>,
    );
    expect(
      await screen.findByText(
        "No signal. This device has nothing on it yet. It fills up when the signal is back.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("shows the reason when the server refuses", async () => {
    setSync({ caughtUp: false, problem: "The farm answered with an error." });
    render(
      <FirstSyncGate>
        <p>Your herd</p>
      </FirstSyncGate>,
    );
    expect(await screen.findByText("The farm answered with an error.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
