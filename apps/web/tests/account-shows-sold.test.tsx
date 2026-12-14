import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import type { OwnerShowCalf } from "../lib/glxy-portal-store.js";

/**
 * The owner's Show calves page once a calf of theirs is sold (SHOW-R12; the
 * owner, 2026-12-10: "yes they see the sale price"): it says sold, the day
 * and the price, and calls the bill final. A calf that went home, or is still
 * here, reads as before.
 */

const view = vi.hoisted(() => ({ calves: [] as unknown[] }));

vi.mock("@/app/(account)/account/_components/portal", () => ({
  portalPage: async () => ({
    actor: {
      id: "01ARZ3NDEKTSV4RRFFQ69G5FU1",
      role: "customer",
      propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FP1",
    },
    view: { timeZone: "America/Chicago" },
  }),
  formatDay: (date: Date, timeZone: string) =>
    date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone }),
}));

vi.mock("@/app/(account)/account/shows/add-show-form", () => ({ AddShowForm: () => null }));
vi.mock("@/lib/glxy-portal-store", () => ({
  ownerShowCalves: async () => ({ linked: true, calves: view.calves }),
}));

const { default: AccountShowsPage } = await import("../app/(account)/account/shows/page.js");

function calf(extra: Partial<OwnerShowCalf> = {}): OwnerShowCalf {
  return {
    id: "01ARZ3NDEKTSV4RRFFQ69G5FE1" as Ulid,
    label: "Comet",
    halterColor: "#1f3a5f",
    packages: "Showing",
    startDate: new Date("2027-01-04T18:00:00Z"),
    daysWorked: 40,
    milestones: [],
    notes: [],
    shows: [],
    photos: [],
    bill: {
      days: 62,
      feed: { cents: 62_000 },
      service: { cents: 93_000 },
      total: { cents: 155_000 },
      unpriced: false,
    },
    dailyFeedRate: { cents: 1000 },
    dailyServiceRate: { cents: 1500 },
    ...extra,
  };
}

async function show(calves: readonly OwnerShowCalf[]) {
  view.calves = [...calves];
  return render(<>{await AccountShowsPage()}</>);
}

beforeEach(() => {
  view.calves = [];
});

describe("the owner's page for a calf that was sold", () => {
  it("says sold, the day and the price, and calls the bill final", async () => {
    await show([calf({ endedOn: new Date("2027-03-06T18:00:00Z"), soldFor: { cents: 240_000 } })]);

    expect(screen.getByText(/· sold Mar 6/)).toBeTruthy();
    expect(screen.getByText("Sold for")).toBeTruthy();
    expect(screen.getByText("$2,400.00")).toBeTruthy();
    expect(screen.getByText("Sold")).toBeTruthy();
    expect(screen.queryByText("Went home")).toBeNull();
    expect(screen.getByRole("heading", { name: "Final bill" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Bill so far" })).toBeNull();
    expect(
      screen.getByText(
        "62 days, the day she came and the day she left included. Billed by the day.",
      ),
    ).toBeTruthy();
  });

  it("says went home, with no price, for a calf that went home", async () => {
    await show([calf({ endedOn: new Date("2027-03-06T18:00:00Z") })]);

    expect(screen.getByText(/· went home Mar 6/)).toBeTruthy();
    expect(screen.getByText("Went home")).toBeTruthy();
    expect(screen.queryByText("Sold for")).toBeNull();
    expect(screen.getByRole("heading", { name: "Final bill" })).toBeTruthy();
  });

  it("keeps the bill 'so far' for a calf still on the program", async () => {
    await show([calf()]);

    expect(screen.getByRole("heading", { name: "Bill so far" })).toBeTruthy();
    expect(screen.getByText("Going home")).toBeTruthy();
    expect(screen.queryByText("Sold for")).toBeNull();
    expect(screen.getByText("62 days, the day she came included. Billed by the day.")).toBeTruthy();
  });
});
