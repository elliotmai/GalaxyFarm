import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, FeedingPlan, Task, Ulid, Zone } from "@galaxy-farm/core";
import type { FeedType } from "@galaxy-farm/module-feed";

/**
 * A tapped pen in the feed room, and the store behind it (decision 99).
 *
 * The tap is drawn at once, ahead of the write. What is pinned here is when
 * that stops being the screen's own answer: once the synced store agrees, the
 * store is the authority again, so a pen un-ticked on another screen reads
 * "not fed" here too and is not left showing the tap from an hour ago.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const PEN = "01ARZ3NDEKTSV4RRFFQ69G5FZ1" as Ulid;
const MIX = "01ARZ3NDEKTSV4RRFFQ69G5FF1" as Ulid;
const HEIFER = "01ARZ3NDEKTSV4RRFFQ69G5FA1" as Ulid;
const ROW = "01ARZ3NDEKTSV4RRFFQ69G5FT1" as Ulid;
const MADE = new Date(2026, 0, 1);
const base = { propertyId: PROPERTY, createdAt: MADE, updatedAt: MADE };

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));
const action = vi.hoisted(() => ({ calls: [] as { sourceKey?: string; done: boolean }[] }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
  usePathname: () => "/kiosk/feed-room",
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
}));

vi.mock("@/app/_components/sync-provider", () => ({
  useSyncEngine: () => ({ syncNow: async () => {}, caughtUp: true }),
}));

vi.mock("@/app/(kiosk)/kiosk/_actions", () => ({
  setKioskChoreDone: async (input: { sourceKey?: string; done: boolean }) => {
    action.calls.push(input);
    return { ok: true, id: "01ARZ3NDEKTSV4RRFFQ69G5FT1" };
  },
}));

const { ToastProvider } = await import("@galaxy-farm/ui");
const { FeedRoomScreen } = await import("../app/(kiosk)/kiosk/feed-room/feed-room-screen.js");

const PLAN = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5FQ1" as Ulid,
  name: "Show heifers",
  species: "cattle",
  animalIds: [HEIFER],
  flockIds: [],
  portion: "each",
  placeZoneId: PEN,
  lines: [
    {
      feedTypeId: MIX,
      amount: { amount: 8, unit: "lb" },
      frequency: "twice_daily",
      timeOfDay: "morning",
    },
  ],
  active: true,
} as unknown as FeedingPlan;

const tree = () => (
  <ToastProvider>
    <FeedRoomScreen propertyId={PROPERTY} />
  </ToastProvider>
);
const pen = () => screen.getByRole("button", { name: /^Show pen, morning/ });

/** The row the tick is stored as, as it comes back in a sync. */
const row = (done: boolean): Task =>
  ({
    ...base,
    id: ROW,
    title: "Feed the show pen",
    sourceKey: action.calls[0]?.sourceKey,
    ...(done ? { completedAt: new Date() } : {}),
  }) as Task;

beforeEach(() => {
  action.calls = [];
  stored.current = {
    feedingPlans: [PLAN],
    zones: [{ ...base, id: PEN, name: "Show pen" } as Zone],
    feedTypes: [{ ...base, id: MIX, name: "Show mix" } as unknown as FeedType],
    animals: [{ ...base, id: HEIFER, status: "active" } as unknown as Animal],
  };
});

describe("a pen tapped in the feed room", () => {
  it("reads fed on the tap, then goes by the store once the store agrees", async () => {
    const user = userEvent.setup();
    const { rerender } = render(tree());
    expect(pen()).toHaveAttribute("aria-pressed", "false");

    await user.click(pen());
    expect(pen()).toHaveAttribute("aria-pressed", "true");
    expect(action.calls).toMatchObject([{ done: true }]);

    // The sync brings the tick back as a stored row.
    stored.current = { ...stored.current, tasks: [row(true)] };
    rerender(tree());
    expect(pen()).toHaveAttribute("aria-pressed", "true");

    // Somebody un-ticks it on another screen, and that syncs in.
    stored.current = { ...stored.current, tasks: [row(false)] };
    rerender(tree());
    expect(pen()).toHaveAttribute("aria-pressed", "false");

    // The next tap here ticks it, as the screen says it will.
    await user.click(pen());
    expect(action.calls.at(-1)).toMatchObject({ done: true });
  });
});
