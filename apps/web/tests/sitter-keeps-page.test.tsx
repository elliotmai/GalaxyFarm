import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  choreDaySheet,
  type FeedingPlan,
  type Task,
  type Ulid,
  type Zone,
} from "@galaxy-farm/core";
import type { FeedType } from "@galaxy-farm/module-feed";

import { snapshotKeysIn } from "@/lib/open-snapshot";
import { sitterDaySheet } from "@/lib/sitter-day";
import { EMPTY_SITTER_VIEW } from "@/lib/sitter-store";

/**
 * The sitter's page never loses what it loaded (audit F1, F2, F3).
 *
 * A failed refresh used to swap the chores and the phone numbers for an
 * apology, a planned feeding stayed off the list until somebody had done it,
 * and a tick grayed, waited and came back unticked. Each of those is held down
 * here.
 */

const setChoreDone = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/app/(sitter)/sitter/_components/chore-actions", () => ({
  setChoreDone: (...args: unknown[]) => setChoreDone(...args),
}));

const { KeepLastGood } = await import("../app/_components/keep-last-good.js");
const { SitterScreen } = await import("../app/(sitter)/sitter/_components/sitter-screen.js");
const { SitterChores } = await import("../app/(sitter)/sitter/_components/sitter-chores.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const SITTER = "01ARZ3NDEKTSV4RRFFQ69G5U03" as Ulid;
const NOW = new Date(2026, 11, 10, 10, 3);
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const base = { propertyId: PROPERTY, createdAt: NOW, updatedAt: NOW };

const hay = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5F04" as Ulid,
  title: "Hay to the cows",
  dueAt: new Date(2026, 11, 10, 7, 0),
} as Task;

const keep = (state: "ok" | "failed" | "forget", children: React.ReactNode) => (
  <KeepLastGood
    state={state}
    loadedAt={NOW}
    scope="sitter:test"
    timeZone={TZ}
    frozenNote="Ticking is off until it loads."
  >
    {children}
  </KeepLastGood>
);

beforeEach(() => {
  // The page shows only the time when a load happened today, so hold "today" still.
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  localStorage.clear();
  setChoreDone.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a refresh that fails", () => {
  it("leaves the page that loaded on screen, with one line saying so", () => {
    const view = render(keep("ok", <a href="tel:5550142">Call the vet</a>));
    view.rerender(keep("failed", <p>Could not load the guide</p>));

    expect(screen.getByRole("link", { name: "Call the vet" })).toBeInTheDocument();
    expect(screen.queryByText("Could not load the guide")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(
      /^Could not refresh\. Showing what loaded at 10:03 AM\./,
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("goes back to the fresh page as soon as one loads", () => {
    const view = render(keep("ok", <p>Morning list</p>));
    view.rerender(keep("failed", <p>apology</p>));
    view.rerender(keep("ok", <p>Evening list</p>));

    expect(screen.getByText("Evening list")).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("a reload that fails", () => {
  it("shows the copy kept on the device, with its boxes switched off", () => {
    render(
      keep(
        "ok",
        <label>
          <input type="checkbox" /> Hay to the cows <a href="tel:5550142">Call the vet</a>
        </label>,
      ),
    ).unmount();

    // A new page load: nothing in memory, and the server could not answer.
    render(keep("failed", <p>Could not load the guide</p>));

    expect(screen.getByRole("link", { name: "Call the vet" })).toHaveAttribute(
      "href",
      "tel:5550142",
    );
    expect(screen.getByRole("checkbox")).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Could not load. Showing what loaded at 10:03 AM. Ticking is off until it loads.",
    );
    expect(screen.queryByText("Could not load the guide")).toBeNull();
  });

  it("says only that it could not load when this device has nothing kept", () => {
    render(keep("failed", <p>Could not load the guide</p>));

    expect(screen.getByText("Could not load the guide")).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("keeps nothing once the visit is over, and signing out clears it too", () => {
    render(keep("ok", <p>The gate code is 4417</p>)).unmount();
    // Under the prefix sign-out already clears.
    expect(snapshotKeysIn(localStorage)).toHaveLength(1);

    render(keep("forget", <p>This visit is over</p>));
    expect(snapshotKeysIn(localStorage)).toHaveLength(0);
  });
});

describe("the page when the guide could not be read", () => {
  it("states no fact it does not know", () => {
    render(
      <SitterScreen
        farmName="Flying Double M"
        view={EMPTY_SITTER_VIEW}
        chores={[]}
        day={NOW}
        timeZone={TZ}
        mayTick
        unavailable="The guide could not be loaded just now."
      />,
    );

    expect(screen.getByText("Could not load the guide")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.queryByText(/Nothing on today/)).toBeNull();
    expect(screen.queryByText(/No number is written down/)).toBeNull();
    expect(screen.queryByText(/No guide written yet/)).toBeNull();
  });
});

describe("ticking a chore", () => {
  const chores = () => choreDaySheet({ tasks: [hay], templates: [] }, NOW, NOW);
  const list = () => (
    <SitterChores entries={chores()} day={NOW} timeZone={TZ} zones={[]} mayTick actorId={SITTER} />
  );

  it("fills the box at once, before the farm has answered", () => {
    setChoreDone.mockReturnValue(new Promise(() => {}));
    render(list());

    fireEvent.click(screen.getByRole("checkbox"));

    expect(screen.getByRole("checkbox")).toBeChecked();
    expect(screen.getByRole("checkbox")).toBeEnabled();
    expect(screen.getByText("All done for today. Thank you.")).toBeInTheDocument();
    expect(screen.getByText(/^Done by you/)).toBeInTheDocument();
  });

  it("takes the tick back and says which chore, when the save fails", async () => {
    setChoreDone.mockResolvedValue({ ok: false, error: "Your access may have ended." });
    render(list());

    await act(async () => {
      fireEvent.click(screen.getByRole("checkbox"));
    });

    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(screen.getByRole("alert")).toHaveTextContent(
      '"Hay to the cows" was not saved. Your access may have ended.',
    );
  });

  it("takes the tick back when there is no signal at all", async () => {
    setChoreDone.mockRejectedValue(new TypeError("Failed to fetch"));
    render(list());

    await act(async () => {
      fireEvent.click(screen.getByRole("checkbox"));
    });

    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(screen.getByRole("alert")).toHaveTextContent("No signal. Try again in a moment.");
  });
});

describe("a helper's day", () => {
  const NORTH = "01ARZ3NDEKTSV4RRFFQ69G5FZ1" as Ulid;
  const HAY = "01ARZ3NDEKTSV4RRFFQ69G5FF1" as Ulid;
  const plan = {
    ...base,
    id: "01ARZ3NDEKTSV4RRFFQ69G5FQ1" as Ulid,
    name: "Boarders",
    species: "cattle",
    animalIds: [],
    flockIds: [],
    placeZoneId: NORTH,
    portion: "each",
    active: true,
    lines: [
      {
        feedTypeId: HAY,
        amount: { amount: 40, unit: "lb" },
        frequency: "once_daily",
        timeOfDay: "evening",
      },
    ],
  } as unknown as FeedingPlan;

  it("lists a planned feeding as an open row, with the amount, before anyone has done it", () => {
    const rows = sitterDaySheet(
      {
        propertyId: PROPERTY,
        tasks: [hay],
        templates: [],
        plans: [plan],
        zones: [{ id: NORTH, name: "North Trap" }] as unknown as Zone[],
        feeds: [{ id: HAY, name: "Coastal hay" }] as unknown as FeedType[],
        flocks: [],
        flockAdjustments: [],
      },
      NOW,
      NOW,
    );

    const feeding = rows.find((row) => row.id.startsWith("feeding:"));
    expect(feeding).toBeDefined();
    expect(feeding?.completedAt).toBeUndefined();
    expect(`${feeding?.title} ${feeding?.detail}`).toMatch(/40 lb Coastal hay/);
    expect(rows.map((row) => row.title)).toContain("Hay to the cows");
  });
});
