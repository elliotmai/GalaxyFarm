import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Ulid, Zone } from "@galaxy-farm/core";
import {
  LOW_ACID_SOURCES,
  type Bed,
  type Crop,
  type GardenCareLog,
  type Planting,
  type PreservationLog,
  type Variety,
} from "@galaxy-farm/module-garden";

/**
 * Sprays, manure and jars (GARDEN-R7, R8, R19).
 *
 * A spray or a spreading of manure carries its rate and its pre-harvest
 * interval; the care form says the day picking is allowed again and the
 * harvest form warns inside it, without ever stopping the save. A canned
 * low-acid batch carries its lot and links out to the extension process
 * times. Made-up beds and crops only.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const NOW = new Date("2026-06-15T12:00:00Z");

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));
const writes = vi.hoisted(() => ({
  created: [] as Record<string, unknown>[],
  updated: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
  useRecord: () => ({ record: undefined, loading: false }),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: (store: string) => ({
    create: async (input: Record<string, unknown>) => {
      writes.created.push({ store, ...input });
      return { ok: true, value: { id: "01ARZ3NDEKTSV4RRFFQ69G5GZZ", ...input } };
    },
    update: async (id: string, patch: Record<string, unknown>) => {
      writes.updated.push({ store, id, ...patch });
      return { ok: true, value: patch };
    },
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

const { ToastProvider, ConfirmProvider } = await import("@galaxy-farm/ui");
const { PlantingsScreen } =
  await import("../app/(admin)/admin/garden/plantings/_components/plantings-screen.js");
const { HarvestScreen } =
  await import("../app/(admin)/admin/garden/harvest/_components/harvest-screen.js");

const base = { propertyId: PROPERTY, createdAt: NOW, updatedAt: NOW };
const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5G${String(n).padStart(2, "0")}` as Ulid;

const GARDEN = {
  ...base,
  id: id(1),
  name: "Kitchen garden",
  type: "garden_area",
  indoor: false,
  baselineSafetyLevel: 1,
  waterSourceIds: [],
  resting: false,
  active: true,
} as Zone;

const BED = {
  ...base,
  id: id(2),
  zoneId: GARDEN.id,
  name: "The long bed",
  type: "raised_bed",
  active: true,
} as Bed;

const TOMATO = { ...base, id: id(10), name: "Tomato", family: "Solanaceae" } as Crop;
const PURPLE = { ...base, id: id(20), cropId: TOMATO.id, name: "Purple Ridge" } as Variety;

const GROWING = {
  ...base,
  id: id(30),
  bedId: BED.id,
  varietyId: PURPLE.id,
  method: "transplant",
  status: "harvesting",
  plantedOn: new Date("2026-04-01T12:00:00Z"),
} as Planting;

/** Sprayed three days ago with a week to wait: picking opens on Jun 19. */
const SPRAY = {
  ...base,
  id: id(40),
  bedId: BED.id,
  plantingId: GROWING.id,
  action: "pest_treatment",
  performedOn: new Date("2026-06-12T12:00:00Z"),
  product: "Spinosad",
  rate: "2 oz per gallon",
  preHarvestDays: 7,
} as GardenCareLog;

const BEANS = {
  ...base,
  id: id(50),
  label: "Green beans",
  method: "canned",
  quantity: 7,
  unit: "quart",
  preservedOn: new Date("2026-06-10T12:00:00Z"),
  lot: "0610-A",
  lowAcid: true,
} as PreservationLog;

function wrap(node: React.ReactNode) {
  render(
    <ToastProvider>
      <ConfirmProvider>{node}</ConfirmProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  writes.created = [];
  writes.updated = [];
  stored.current = {
    zones: [GARDEN],
    beds: [BED],
    crops: [TOMATO],
    varieties: [PURPLE],
    plantings: [GROWING],
    harvestLogs: [],
    preservationLogs: [],
    gardenCareLogs: [],
    seasonPlans: [],
    plannedPlantings: [],
  };
});

afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

async function openCare(user: ReturnType<typeof userEvent.setup>) {
  wrap(<PlantingsScreen propertyId={PROPERTY} actorId={ACTOR} />);
  await user.click(screen.getByRole("tab", { name: "Care" }));
}

describe("recording a spray or manure", () => {
  it("takes the rate and the interval, and says the day picking is allowed again", async () => {
    const user = userEvent.setup();
    await openCare(user);
    await user.click(screen.getByRole("button", { name: "Record the first entry" }));
    const panel = within(screen.getByRole("dialog"));

    await user.selectOptions(panel.getByLabelText(/Bed or planting/), `planting:${GROWING.id}`);
    await user.selectOptions(panel.getByLabelText(/What was done/), "pest_treatment");
    await user.type(panel.getByLabelText(/^Product/), "Spinosad");
    await user.type(panel.getByLabelText(/^Rate/), "2 oz per gallon");
    await user.type(panel.getByLabelText(/^Days before harvest/), "7");

    // Today is Jun 15, so a week's wait opens picking on the 22nd.
    expect(panel.getByRole("status").textContent).toContain("Harvest allowed from Jun 22, 2026");

    await user.click(panel.getByRole("button", { name: "Record it" }));
    expect(writes.created[0]).toMatchObject({
      store: "gardenCareLogs",
      plantingId: GROWING.id,
      bedId: BED.id,
      action: "pest_treatment",
      product: "Spinosad",
      rate: "2 oz per gallon",
      preHarvestDays: 7,
    });
  });

  it("offers manure as its own thing, against the bed itself", async () => {
    const user = userEvent.setup();
    await openCare(user);
    await user.click(screen.getByRole("button", { name: "Record the first entry" }));
    const panel = within(screen.getByRole("dialog"));

    await user.selectOptions(panel.getByLabelText(/Bed or planting/), `bed:${BED.id}`);
    await user.selectOptions(panel.getByLabelText(/What was done/), "manure");
    await user.type(panel.getByLabelText(/^Days before harvest/), "120");
    await user.click(panel.getByRole("button", { name: "Record it" }));

    expect(writes.created[0]).toMatchObject({
      store: "gardenCareLogs",
      bedId: BED.id,
      action: "manure",
      preHarvestDays: 120,
    });
    expect(writes.created[0]?.["plantingId"]).toBeUndefined();
  });

  it("asks neither of watering, and drops a figure typed before the action changed", async () => {
    const user = userEvent.setup();
    await openCare(user);
    await user.click(screen.getByRole("button", { name: "Record the first entry" }));
    const panel = within(screen.getByRole("dialog"));

    // Water is what the form opens on.
    expect(panel.queryByLabelText(/^Days before harvest/)).toBeNull();
    expect(panel.queryByLabelText(/^Rate/)).toBeNull();

    await user.selectOptions(panel.getByLabelText(/Bed or planting/), `bed:${BED.id}`);
    await user.selectOptions(panel.getByLabelText(/What was done/), "fertilize");
    await user.type(panel.getByLabelText(/^Days before harvest/), "14");
    await user.selectOptions(panel.getByLabelText(/What was done/), "water");
    expect(panel.queryByRole("status")).toBeNull();
    await user.click(panel.getByRole("button", { name: "Record it" }));

    expect(writes.created[0]).toMatchObject({ action: "water" });
    expect(writes.created[0]?.["preHarvestDays"]).toBeUndefined();
    expect(writes.created[0]?.["rate"]).toBeUndefined();
  });

  it("says the rate and the day on the entry's row", async () => {
    stored.current = { ...stored.current, gardenCareLogs: [SPRAY] };
    const user = userEvent.setup();
    await openCare(user);

    const row = within(screen.getByRole("list", { name: "Garden care log" })).getByRole("listitem");
    expect(row.textContent).toContain("Spinosad");
    expect(row.textContent).toContain("2 oz per gallon");
    expect(row.textContent).toContain("7 days before harvest, pick from Jun 19, 2026");
  });

  it("opens on the bed whose page sent it, ready for a product", async () => {
    window.history.replaceState(null, "", `/admin/garden/plantings?careFor=${BED.id}`);
    wrap(<PlantingsScreen propertyId={PROPERTY} actorId={ACTOR} />);

    expect(await screen.findByRole("tab", { name: "Care" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const panel = within(screen.getByRole("dialog", { name: "Record care" }));
    expect((panel.getByLabelText(/Bed or planting/) as HTMLSelectElement).value).toBe(
      `bed:${BED.id}`,
    );
    expect(panel.getByLabelText(/^Days before harvest/)).toBeTruthy();
  });

  it("opens that form once: leaving Care and coming back shows the log", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", `/admin/garden/plantings?careFor=${BED.id}`);
    wrap(<PlantingsScreen propertyId={PROPERTY} actorId={ACTOR} />);

    const panel = within(await screen.findByRole("dialog", { name: "Record care" }));
    await user.click(panel.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("tab", { name: "Beds" }));
    await user.click(screen.getByRole("tab", { name: "Care" }));

    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("picking inside a pre-harvest interval", () => {
  async function openHarvest(user: ReturnType<typeof userEvent.setup>) {
    stored.current = { ...stored.current, gardenCareLogs: [SPRAY] };
    wrap(<HarvestScreen propertyId={PROPERTY} actorId={ACTOR} />);
    await user.click(screen.getByRole("tab", { name: "Harvest log" }));
    await user.click(screen.getByRole("button", { name: "Record the first harvest" }));
    return within(screen.getByRole("dialog"));
  }

  it("warns with what went on and the day it clears, and still saves", async () => {
    const user = userEvent.setup();
    const panel = await openHarvest(user);

    const warning = panel.getByRole("status");
    expect(warning.textContent).toContain("Inside a pre-harvest interval");
    expect(warning.textContent).toContain("Spinosad on Jun 12, 2026, with 7 days before harvest");
    expect(warning.textContent).toContain("Picking is allowed from Jun 19, 2026");

    // It warns and never blocks (GARDEN-R7).
    await user.click(panel.getByRole("button", { name: "Record it" }));
    expect(writes.created[0]).toMatchObject({ store: "harvestLogs", plantingId: GROWING.id });
  });

  it("says nothing once the picking is dated on or after the day it clears", async () => {
    const user = userEvent.setup();
    const panel = await openHarvest(user);

    const day = panel.getByLabelText(/Picked on/);
    await user.clear(day);
    await user.type(day, "2026-06-19");
    expect(panel.queryByRole("status")).toBeNull();

    await user.clear(day);
    await user.type(day, "2026-06-18");
    expect(panel.getByRole("status").textContent).toContain("Inside a pre-harvest interval");
  });

  it("says nothing about a picking dated before the spray went on", async () => {
    const user = userEvent.setup();
    const panel = await openHarvest(user);

    const day = panel.getByLabelText(/Picked on/);
    await user.clear(day);
    await user.type(day, "2026-06-11");
    expect(panel.queryByRole("status")).toBeNull();
  });

  it("refuses a picking with no day, on the field, and saves nothing", async () => {
    const user = userEvent.setup();
    const panel = await openHarvest(user);

    await user.clear(panel.getByLabelText(/Picked on/));
    await user.click(panel.getByRole("button", { name: "Record it" }));

    expect(panel.getByText("Pick the day it was picked.")).toBeTruthy();
    expect(writes.created).toHaveLength(0);
  });
});

describe("jars with a lot, and low-acid food", () => {
  async function openPantry(user: ReturnType<typeof userEvent.setup>) {
    wrap(<HarvestScreen propertyId={PROPERTY} actorId={ACTOR} />);
    await user.click(screen.getByRole("button", { name: "Record the first batch" }));
    return within(screen.getByRole("dialog"));
  }

  it("links a low-acid batch to the extension tables and saves its lot", async () => {
    const user = userEvent.setup();
    const panel = await openPantry(user);

    await user.type(panel.getByLabelText(/^Label/), "Green beans");
    await user.type(panel.getByLabelText(/^Lot/), "0610-A");
    // No links until it is said to be low-acid.
    expect(panel.queryByRole("link")).toBeNull();
    await user.click(panel.getByLabelText(/Low-acid food/));

    const links = panel.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(
      LOW_ACID_SOURCES.map((source) => source.href),
    );
    for (const link of links) {
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toContain("noreferrer");
    }
    // The form keeps no time, pressure or altitude of its own.
    expect(panel.queryByLabelText(/altitude|minutes|pressure|pounds/i)).toBeNull();

    await user.click(panel.getByRole("button", { name: "Put it by" }));
    expect(writes.created[0]).toMatchObject({
      store: "preservationLogs",
      label: "Green beans",
      method: "canned",
      lot: "0610-A",
      lowAcid: true,
    });
  });

  it("asks low-acid only of canned food, and drops the mark when the method changes", async () => {
    const user = userEvent.setup();
    const panel = await openPantry(user);

    await user.type(panel.getByLabelText(/^Label/), "Corn");
    await user.click(panel.getByLabelText(/Low-acid food/));
    await user.selectOptions(panel.getByLabelText(/^Method/), "frozen");
    expect(panel.queryByLabelText(/Low-acid food/)).toBeNull();
    expect(panel.queryByRole("link")).toBeNull();

    await user.click(panel.getByRole("button", { name: "Put it by" }));
    expect(writes.created[0]).toMatchObject({ method: "frozen" });
    expect(writes.created[0]?.["lowAcid"]).toBeUndefined();
  });

  it("shows the lot and the mark on the batch, with the links under the list", () => {
    stored.current = { ...stored.current, preservationLogs: [BEANS] };
    wrap(<HarvestScreen propertyId={PROPERTY} actorId={ACTOR} />);

    const batch = within(screen.getByRole("list", { name: "Pantry batches" })).getByRole(
      "listitem",
    );
    expect(batch.textContent).toContain("Lot 0610-A");
    expect(batch.textContent).toContain("Low-acid");
    expect(
      screen.getAllByRole("link").filter((link) => link.getAttribute("target") === "_blank"),
    ).toHaveLength(LOW_ACID_SOURCES.length);
  });

  it("opens a batch with its lot and mark, and unticking takes the mark off", async () => {
    stored.current = { ...stored.current, preservationLogs: [BEANS] };
    const user = userEvent.setup();
    wrap(<HarvestScreen propertyId={PROPERTY} actorId={ACTOR} />);

    await user.click(screen.getByRole("button", { name: /^Edit Green beans/ }));
    const panel = within(screen.getByRole("dialog"));
    expect((panel.getByLabelText(/^Lot/) as HTMLInputElement).value).toBe("0610-A");
    expect((panel.getByLabelText(/Low-acid food/) as HTMLInputElement).checked).toBe(true);

    await user.click(panel.getByLabelText(/Low-acid food/));
    await user.click(panel.getByRole("button", { name: "Save changes" }));
    expect(writes.updated[0]).toMatchObject({ store: "preservationLogs", id: BEANS.id });
    expect("lowAcid" in (writes.updated[0] ?? {})).toBe(true);
    expect(writes.updated[0]?.["lowAcid"]).toBeUndefined();
  });
});
