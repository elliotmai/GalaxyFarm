import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import type { EggReturn } from "../lib/chores.js";

/**
 * Egg Quick-Entry (spec §4.4, §5.4): how many, and nothing else.
 *
 * Counted up on the big buttons and logged once as one row, with no color or
 * size asked for — and, when it was opened by ticking off the egg round,
 * handed straight back to the board it came from.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const COOP = "01ARZ3NDEKTSV4RRFFQ69G5C01" as Ulid;

const calls = vi.hoisted(() => ({
  logged: [] as unknown[],
  removed: [] as unknown[],
  pushed: [] as string[],
  eggLogs: [] as unknown[],
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: (href: string) => calls.pushed.push(href) }),
  usePathname: () => "/kiosk/eggs",
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({
    records:
      store === "flocks"
        ? [{ id: COOP, propertyId: PROPERTY, name: "Main coop", active: true }]
        : store === "eggLogs"
          ? calls.eggLogs
          : [],
    loading: false,
  }),
}));

vi.mock("@/app/_components/sync-provider", () => ({
  useSyncEngine: () => ({ store: {}, syncNow: async () => {} }),
}));

vi.mock("@/app/(kiosk)/kiosk/_components/kiosk-weather", () => ({ KioskWeather: () => null }));

vi.mock("@/app/(kiosk)/kiosk/_actions", () => ({
  logKioskEggs: async (input: unknown) => {
    calls.logged.push(input);
    return { ok: true, id: "01ARZ3NDEKTSV4RRFFQ69G5E99" };
  },
  removeKioskEggs: async (input: unknown) => {
    calls.removed.push(input);
    return { ok: true };
  },
}));

const { ToastProvider } = await import("@galaxy-farm/ui");
const { EggsBoardScreen } = await import("../app/(kiosk)/kiosk/eggs/eggs-board-screen.js");

beforeEach(() => {
  calls.logged = [];
  calls.removed = [];
  calls.pushed = [];
  calls.eggLogs = [];
});

function view(returnTo?: EggReturn) {
  return render(
    <ToastProvider>
      <EggsBoardScreen propertyId={PROPERTY} returnTo={returnTo} />
    </ToastProvider>,
  );
}

describe("Egg Quick-Entry", () => {
  it("asks how many and nothing else", () => {
    view();

    expect(screen.queryByText(/brown|large|medium|color|size/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Count the eggs first" })).toBeDisabled();
  });

  it("logs the collection once, as one count", async () => {
    view();

    await userEvent.click(screen.getByRole("button", { name: "Add 12" }));
    await userEvent.click(screen.getByRole("button", { name: "Add 1" }));
    await userEvent.click(screen.getByRole("button", { name: "Add 1" }));
    await userEvent.click(screen.getByRole("button", { name: "One fewer" }));
    await userEvent.click(screen.getByRole("button", { name: "Log 13 eggs" }));

    // With an id of its own, so a count sent twice is one collection.
    expect(calls.logged).toEqual([{ flockId: COOP, count: 13, id: expect.any(String) }]);
    // Opened from the boards, it stays put for the next coop.
    expect(calls.pushed).toEqual([]);
  });

  it("offers Undo after logging, which takes that collection back", async () => {
    view();

    await userEvent.click(screen.getByRole("button", { name: "Add 6" }));
    await userEvent.click(screen.getByRole("button", { name: "Log 6 eggs" }));
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));

    expect(calls.removed).toEqual([{ id: (calls.logged[0] as { id: string }).id }]);
    expect(await screen.findByText("Removed 6 eggs.")).toBeInTheDocument();
  });

  it("lists today's collections, each with Remove", async () => {
    calls.eggLogs = [
      {
        id: "01ARZ3NDEKTSV4RRFFQ69G5E01",
        propertyId: PROPERTY,
        flockId: COOP,
        total: 7,
        collectedOn: new Date(),
      },
    ];
    view();

    await userEvent.click(screen.getByRole("button", { name: /^Remove 7 eggs logged at/ }));

    expect(calls.removed).toEqual([{ id: "01ARZ3NDEKTSV4RRFFQ69G5E01" }]);
    // Removed by mistake: Undo logs the same count again.
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(calls.logged).toEqual([{ flockId: COOP, count: 7, id: expect.any(String) }]);
  });

  it("hands back to the chore board it was opened from", async () => {
    view("/kiosk/chores");

    expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/kiosk/chores");

    await userEvent.click(screen.getByRole("button", { name: "Add 6" }));
    await userEvent.click(screen.getByRole("button", { name: "Log 6 eggs" }));

    expect(calls.pushed).toEqual(["/kiosk/chores"]);
  });

  it("inside Hive, asks Hive to close it once logged, with no back link of its own", async () => {
    const posted: unknown[] = [];
    const parent = { postMessage: (message: unknown) => posted.push(message) };
    const spy = vi.spyOn(window, "parent", "get").mockReturnValue(parent as unknown as Window);

    view("hive");

    expect(screen.queryByRole("link", { name: "Back" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Add 12" }));
    await userEvent.click(screen.getByRole("button", { name: "Log 12 eggs" }));

    expect(calls.logged).toEqual([{ flockId: COOP, count: 12, id: expect.any(String) }]);
    expect(posted).toEqual([{ type: "hive:close", v: 1 }]);
    expect(calls.pushed).toEqual([]);
    spy.mockRestore();
  });
});
