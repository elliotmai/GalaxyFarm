import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

/**
 * The kiosk calendar shows events only (audit E8): a day's chores are one
 * count, and a day with nothing but chores is not listed at all.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const base = {
  propertyId: PROPERTY,
  createdAt: new Date(2026, 0, 1),
  updatedAt: new Date(2026, 0, 1),
};

const at = (daysAhead: number, hour: number) => {
  const date = new Date();
  date.setDate(date.getDate() + daysAhead);
  date.setHours(hour, 0, 0, 0);
  return date;
};

const RECORDS: Readonly<Record<string, readonly unknown[]>> = {
  calendarEvents: [
    {
      ...base,
      id: "01ARZ3NDEKTSV4RRFFQ69G5E01",
      title: "Vet, preg checks",
      at: at(3, 9),
      allDay: false,
    },
  ],
  tasks: [
    { ...base, id: "01ARZ3NDEKTSV4RRFFQ69G5T01", title: "Refill chicken feeder", dueAt: at(0, 23) },
    { ...base, id: "01ARZ3NDEKTSV4RRFFQ69G5T02", title: "Check water tanks", dueAt: at(0, 23) },
    { ...base, id: "01ARZ3NDEKTSV4RRFFQ69G5T03", title: "Wash the trailer", dueAt: at(5, 12) },
  ],
};

const sync = vi.hoisted(() => ({ caughtUp: true }));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: RECORDS[store] ?? [], loading: false }),
}));
vi.mock("@/lib/local/use-gestation-days", () => ({
  useGestationDays: () => 283,
  usePregCheckPlan: () => ({
    method: "ultrasound",
    days: { blood: 30, ultrasound: 35, palpation: 45 },
  }),
}));
vi.mock("@/app/_components/sync-provider", () => ({
  useSyncEngine: () => ({ store: {}, syncNow: async () => {}, caughtUp: sync.caughtUp }),
}));
vi.mock("@/app/(kiosk)/kiosk/_components/kiosk-weather", () => ({ KioskWeather: () => null }));

const { CalendarBoardScreen } =
  await import("../app/(kiosk)/kiosk/calendar/calendar-board-screen.js");

describe("Calendar board", () => {
  it("lists events, and counts a day's chores in one line", () => {
    render(<CalendarBoardScreen propertyId={PROPERTY} />);

    expect(screen.getByText("Vet, preg checks")).toBeInTheDocument();
    expect(screen.queryByText("Refill chicken feeder")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "2 chores today" })).toHaveAttribute(
      "href",
      "/kiosk/chores",
    );
  });

  it("leaves out a day that holds nothing but chores", () => {
    render(<CalendarBoardScreen propertyId={PROPERTY} />);

    // Today and the vet's day; the trailer's day is a chore day only.
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(2);
    expect(screen.queryByText("Wash the trailer")).not.toBeInTheDocument();
  });
});
