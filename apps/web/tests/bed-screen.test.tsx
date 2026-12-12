import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";

/**
 * One garden bed's page (look K5): the shape one animal's page has. Pins the
 * news, the story, where it is, the one-tap care buttons and the one history.
 * Made-up beds and crops only.
 */

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
  useStoresReady: () => true,
}));

const writes = vi.hoisted(() => ({
  created: [] as Record<string, unknown>[],
  removed: [] as string[],
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (input: Record<string, unknown>) => {
      writes.created.push(input);
      return { ok: true, value: { id: "01ARZ3NDEKTSV4RRFFQ69G5Z99", ...input } };
    },
    update: async (id: string, patch: Record<string, unknown>) => ({
      ok: true,
      value: { id, ...patch },
    }),
    remove: async (id: string) => {
      writes.removed.push(id);
      return { ok: true, value: {} };
    },
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/garden/bed/01ARZ3NDEKTSV4RRFFQ69G5B01",
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}));

const { BedScreen } =
  await import("../app/(admin)/admin/garden/bed/[id]/_components/bed-screen.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const BED = "01ARZ3NDEKTSV4RRFFQ69G5B01" as Ulid;
const ZONE = "01ARZ3NDEKTSV4RRFFQ69G5Z01" as Ulid;
const TOMATO = "01ARZ3NDEKTSV4RRFFQ69G5C01" as Ulid;
const BASIL = "01ARZ3NDEKTSV4RRFFQ69G5C02" as Ulid;
const PURPLE = "01ARZ3NDEKTSV4RRFFQ69G5V01" as Ulid;
const GENOVESE = "01ARZ3NDEKTSV4RRFFQ69G5V02" as Ulid;
const PLANTING = "01ARZ3NDEKTSV4RRFFQ69G5P01" as Ulid;

const base = (id: string) => ({
  id: id as Ulid,
  propertyId: PROPERTY,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
});

const bed = {
  ...base(BED),
  zoneId: ZONE,
  name: "The long bed",
  type: "raised_bed",
  lengthFt: 8,
  widthFt: 4,
  soilNotes: "Compost worked in last fall.",
  active: true,
};

function garden(over: Record<string, readonly unknown[]> = {}) {
  return {
    beds: [bed],
    zones: [{ ...base(ZONE), name: "Kitchen garden", type: "garden_area", active: true }],
    crops: [
      { ...base(TOMATO), name: "Tomato" },
      { ...base(BASIL), name: "Basil" },
    ],
    varieties: [
      { ...base(PURPLE), cropId: TOMATO, name: "Purple Ridge", daysToMaturity: 80 },
      { ...base(GENOVESE), cropId: BASIL, name: "Genovese" },
    ],
    plantings: [
      {
        ...base(PLANTING),
        bedId: BED,
        varietyId: PURPLE,
        method: "transplant",
        plantedOn: new Date("2026-05-03T12:00:00"),
        status: "growing",
        quantity: 6,
      },
    ],
    gardenCareLogs: [
      {
        ...base("01ARZ3NDEKTSV4RRFFQ69G5K01"),
        bedId: BED,
        action: "water",
        performedOn: new Date("2026-06-02T12:00:00"),
      },
    ],
    harvestLogs: [],
    ...over,
  };
}

function view() {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <BedScreen bedId={BED} propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  writes.created = [];
  writes.removed = [];
  stored.current = garden();
});

describe("one garden bed", () => {
  it("says its name and the news in the navy block, then the bed in sentences", () => {
    const { container } = view();

    const hero = container.querySelector("[data-animal-hero]") as HTMLElement;
    expect(within(hero).getByRole("heading", { level: 1, name: "The long bed" })).toBeTruthy();
    expect(hero.querySelector("[data-animal-news]")?.textContent).toContain("1 growing");
    // Its editor lives with the beds list, so Edit is a link to it.
    expect(within(hero).getByRole("link", { name: "Edit" }).getAttribute("href")).toBe(
      `/admin/garden/plantings?tab=beds&bed=${BED}`,
    );

    const story = container.querySelector("[data-animal-story]")?.textContent ?? "";
    expect(story).toContain("Raised bed, 8 by 4 feet, 32 square feet.");
    expect(story).toContain("Tomato is growing here");
    expect(story).toMatch(/Last watered June 2/);
  });

  it("shows the garden it is in, with no move to offer", () => {
    const { container } = view();
    const where = container.querySelector("[data-animal-where]") as HTMLElement;
    expect(within(where).getByRole("link", { name: "Kitchen garden" }).getAttribute("href")).toBe(
      `/admin/farm/${ZONE}`,
    );
    expect(within(where).queryByText(/^Move/)).toBeNull();
  });

  it("writes Watered in one tap, and the toast takes it back", async () => {
    const user = userEvent.setup();
    view();

    // Water is the likely thing on a day with nothing ripe.
    const actions = screen.getByRole("navigation", { name: "Log for this bed" });
    expect(actions.querySelector("[data-lead]")?.textContent).toBe("Watered");
    await user.click(within(actions).getByRole("button", { name: "Watered" }));

    expect(writes.created[0]).toMatchObject({ bedId: BED, action: "water" });
    expect(writes.created[0]?.["performedOn"]).toBeInstanceOf(Date);

    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(writes.removed).toEqual(["01ARZ3NDEKTSV4RRFFQ69G5Z99"]);
  });

  it("sends Planted to the planting form on this bed, and keeps the rest under More", async () => {
    const user = userEvent.setup();
    view();

    const actions = screen.getByRole("navigation", { name: "Log for this bed" });
    expect(within(actions).getByRole("link", { name: "Planted" }).getAttribute("href")).toBe(
      `/admin/garden/plantings?plantIn=${BED}`,
    );
    await user.click(within(actions).getByRole("button", { name: "More" }));
    const more = screen.getByRole("navigation", { name: "More things to log for this bed" });
    await user.click(within(more).getByRole("button", { name: "Soil amended" }));
    expect(writes.created[0]).toMatchObject({ bedId: BED, action: "amend" });
  });

  it("leads with Picked once something is ripe", () => {
    stored.current = garden({
      plantings: [
        {
          ...base(PLANTING),
          bedId: BED,
          varietyId: PURPLE,
          method: "transplant",
          plantedOn: new Date("2026-05-03T12:00:00"),
          status: "harvesting",
        },
      ],
    });
    const { container } = view();

    expect(container.querySelector("[data-animal-news]")?.textContent).toContain("Ready to pick");
    expect(container.querySelector("[data-animal-actions] [data-lead]")?.textContent).toBe(
      "Picked",
    );
  });

  it("puts what was planted, done and picked in one history, and what is ripening above it", () => {
    stored.current = garden({
      harvestLogs: [
        {
          ...base("01ARZ3NDEKTSV4RRFFQ69G5H01"),
          plantingId: PLANTING,
          harvestedOn: new Date("2026-08-01T12:00:00"),
          quantity: 3,
          unit: "lb",
        },
      ],
    });
    view();

    const coming = screen.getByRole("list", { name: "Coming up" });
    expect(within(coming).getByText("Purple Ridge · Tomato ready to pick")).toBeTruthy();

    const past = screen.getByRole("list", { name: /^History for / });
    expect(
      within(past)
        .getAllByRole("listitem")
        .map((row) => row.textContent?.replace(/\s+/g, " ").trim()),
    ).toEqual([
      "Picked Purple Ridge · TomatoAug 1, 2026 · 3 lb",
      "WateredJun 2, 2026",
      "Planted Purple Ridge · TomatoMay 3, 2026 · 6 planted",
    ]);
  });

  it("keeps what grew here and the soil notes one tap away", async () => {
    const user = userEvent.setup();
    view();

    const details = screen.getByRole("group", { name: "Its details" });
    await user.click(within(details).getByRole("button", { name: "What grew here" }));
    expect(
      within(screen.getByRole("list", { name: "What grew here" })).getByText(
        "Purple Ridge · Tomato",
      ),
    ).toBeTruthy();

    await user.click(within(details).getByRole("button", { name: "Details" }));
    expect(screen.getByText("Compost worked in last fall.")).toBeTruthy();
  });

  it("offers nothing to do to a bed taken out of use, and keeps its history", () => {
    stored.current = garden({ beds: [{ ...bed, active: false }] });
    const { container } = view();

    expect(container.querySelector("[data-animal-news]")?.textContent).toContain("Switched off");
    expect(container.querySelector("[data-animal-actions]")).toBeNull();
    expect(screen.getByRole("list", { name: /^History for / })).toBeTruthy();
  });

  it("says so when no bed has that id", () => {
    stored.current = garden({ beds: [] });
    view();
    expect(screen.getByRole("heading", { name: "We couldn't find that bed" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to the beds" })).toBeTruthy();
  });
});
