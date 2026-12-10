import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

/**
 * The Pen Board lists pens only (Eli, 2026-12-10): pens, pastures and stalls,
 * the ones holding stock first. Areas, buildings and coops stay off it, and
 * off the list of places an animal can be moved to.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const COW = "01ARZ3NDEKTSV4RRFFQ69G5A01";

const zone = (n: number, name: string, type: string) => ({
  id: `01ARZ3NDEKTSV4RRFFQ69G5Z0${n}`,
  propertyId: PROPERTY,
  name,
  type,
  active: true,
  baselineSafetyLevel: 1,
});

const ZONES = [
  zone(1, "Barn", "barn"),
  zone(2, "Calving Stall", "stall"),
  zone(3, "Chicken Coop", "coop"),
  zone(4, "North", "area"),
  zone(5, "Pasture", "pasture"),
  zone(6, "Tub and Chute", "working_facility"),
  zone(7, "West Pen", "pen"),
];

const RECORDS: Readonly<Record<string, readonly unknown[]>> = {
  zones: ZONES,
  animals: [{ id: COW, propertyId: PROPERTY, species: "cattle", status: "active", name: "Vega" }],
  zoneAssignments: [{ animalId: COW, zoneId: ZONES[6]?.id, periodFrom: new Date(0) }],
};

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: RECORDS[store] ?? [], loading: false }),
}));
vi.mock("@/lib/local/use-animal-label", () => ({
  useAnimalLabel: () => (animal: { name: string }) => animal.name,
}));
vi.mock("@/app/_components/sync-provider", () => ({
  useSyncEngine: () => ({ store: {}, syncNow: async () => {} }),
}));
vi.mock("@/app/(kiosk)/kiosk/_components/kiosk-weather", () => ({ KioskWeather: () => null }));
vi.mock("@/app/(kiosk)/kiosk/_actions", () => ({ moveKioskAnimal: async () => ({ ok: true }) }));

const { ToastProvider } = await import("@galaxy-farm/ui");
const { PenBoardScreen } = await import("../app/(kiosk)/kiosk/pen-board/pen-board-screen.js");

describe("Pen Board", () => {
  it("shows pens, pastures and stalls, the ones holding stock first", () => {
    render(
      <ToastProvider>
        <PenBoardScreen propertyId={PROPERTY} />
      </ToastProvider>,
    );

    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "West Pen",
      "Calving Stall",
      "Pasture",
    ]);
  });

  it("offers only the other pens as places to move an animal", async () => {
    render(
      <ToastProvider>
        <PenBoardScreen propertyId={PROPERTY} />
      </ToastProvider>,
    );

    await userEvent.click(screen.getByRole("button", { name: "Vega" }));

    const sheet = within(screen.getByRole("dialog"));
    expect(sheet.getAllByRole("button", { name: /Stall|Pasture/ })).toHaveLength(2);
    expect(
      sheet.queryByRole("button", { name: /Barn|Coop|North|Tub|West Pen/ }),
    ).not.toBeInTheDocument();
  });
});
