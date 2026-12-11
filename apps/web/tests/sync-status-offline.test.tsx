import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Offline says so in words (audit J2): in the pill, and in the phone bar's
 * dot, which becomes the same pill only while nothing is set aside.
 */

const state = vi.hoisted(() => ({
  current: {} as unknown,
}));

vi.mock("@/app/_components/sync-provider", () => ({
  useSync: () => state.current,
}));

const { SyncStatus, pillFor } = await import("../app/(admin)/_components/sync-status.js");

function sync(extra: Record<string, unknown>) {
  return {
    offline: false,
    problem: undefined,
    syncing: false,
    pending: 0,
    stuck: 0,
    lastSyncedAt: undefined,
    store: undefined,
    ...extra,
  } as Parameters<typeof pillFor>[0];
}

beforeEach(() => {
  state.current = sync({});
});

describe("the words for each state", () => {
  it("says Offline when nothing waits", () => {
    expect(pillFor(sync({ offline: true })).label).toBe("Offline");
  });

  it("says how many wait to send, in the same words as the rest", () => {
    expect(pillFor(sync({ offline: true, pending: 2 })).label).toBe("Offline · 2 to send");
    expect(pillFor(sync({ problem: "Refused", pending: 2 })).label).toBe(
      "Sync failing · 2 to send",
    );
  });

  it("keeps saying Offline while it retries", () => {
    expect(pillFor(sync({ offline: true, syncing: true, pending: 1 })).label).toBe(
      "Offline · 1 to send",
    );
  });

  it("still puts set-aside changes first", () => {
    expect(pillFor(sync({ offline: true, stuck: 1 })).label).toBe("1 not sent");
  });
});

describe("the phone bar's dot", () => {
  it("shows the words when offline, with the same name and a 44px target", () => {
    state.current = sync({ offline: true, pending: 1 });
    render(<SyncStatus variant="dot" />);

    const button = screen.getByRole("button", { name: "Sync: Offline · 1 to send. Show details" });
    expect(button.textContent).toBe("Offline · 1 to send");
    expect(button.className).toContain("min-h-target");
    const pill = screen.getByText("Offline · 1 to send");
    expect(pill.className).toContain("whitespace-nowrap");
    expect(pill.className).toContain("shrink-0");
  });

  it("keeps the bare dot when online", () => {
    state.current = sync({ pending: 1 });
    render(<SyncStatus variant="dot" />);

    const button = screen.getByRole("button", { name: "Sync: 1 to send. Show details" });
    expect(button.textContent).toBe("");
    expect(button.querySelector("[aria-hidden='true']")).not.toBeNull();
  });

  it("keeps the bare dot when offline with changes set aside", () => {
    state.current = sync({ offline: true, stuck: 1 });
    render(<SyncStatus variant="dot" />);

    const button = screen.getByRole("button", { name: "Sync: 1 not sent. Show details" });
    expect(button.textContent).toBe("");
  });
});
