import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";

/**
 * The Kit screens (spec §5.6, §5.11).
 *
 * Every create and edit on these screens moved from a form on the page into a
 * side panel behind one button, and the tiles and callouts became one line of
 * facts and one line per thing worth interrupting for. These pin that the
 * forms are still there and still write, and that the lines still say what
 * the callouts said — the trigger that fired, the count under the reorder
 * point — rather than only that something is wrong.
 */

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
  useStoresReady: () => true,
}));

const saved = vi.hoisted(() => ({ created: [] as Record<string, unknown>[] }));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (input: Record<string, unknown>) => {
      saved.created.push(input);
      return { ok: true, value: { id: "01ARZ3NDEKTSV4RRFFQ69G5Z99", ...input } };
    },
    update: async (id: string, patch: Record<string, unknown>) => ({
      ok: true,
      value: { id, ...patch },
    }),
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/equipment",
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}));

const { FleetScreen } = await import("../app/(admin)/admin/equipment/_components/fleet-screen.js");
const { EquipmentScreen } =
  await import("../app/(admin)/admin/equipment/[id]/_components/equipment-screen.js");
const { SuppliesScreen } =
  await import("../app/(admin)/admin/supplies/_components/supplies-screen.js");
const { FeedScreen } = await import("../app/(admin)/admin/feed/_components/feed-screen.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const MACHINE = "01ARZ3NDEKTSV4RRFFQ69G5M01" as Ulid;

const base = (id: string) => ({
  id: id as Ulid,
  propertyId: PROPERTY,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
});

function wrap(children: React.ReactNode) {
  return render(
    <ToastProvider>
      <ConfirmProvider>{children}</ConfirmProvider>
    </ToastProvider>,
  );
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

beforeEach(() => {
  saved.created = [];
  stored.current = {};
});

describe("The fleet", () => {
  it("adds a machine in a side panel, and the panel closes when it is saved", async () => {
    const user = userEvent.setup();
    wrap(<FleetScreen propertyId={PROPERTY} actorId={ACTOR} />);

    // An empty fleet has one add button, in its empty state (audit C11).
    expect(screen.queryByRole("button", { name: /^Add machine/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Add the first machine" }));
    const panel = screen.getByRole("dialog", { name: "Add machine" });
    await user.type(within(panel).getByLabelText(/^Name/), "Gooseneck trailer");
    await user.click(within(panel).getByRole("button", { name: "Add machine" }));

    expect(saved.created[0]).toMatchObject({ name: "Gooseneck trailer", status: "in_service" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("One machine", () => {
  beforeEach(() => {
    stored.current = {
      equipment: [
        {
          ...base(MACHINE),
          name: "Gooseneck trailer",
          category: "implement",
          status: "in_service",
          photoKeys: [],
        },
      ],
      meterReadings: [
        {
          ...base("01ARZ3NDEKTSV4RRFFQ69G5R01"),
          equipmentId: MACHINE,
          kind: "miles",
          value: 40000,
          readOn: new Date("2026-06-01T12:00:00"),
        },
      ],
      // Blown past: 40,000 miles against a 10,000-mile interval never done.
      maintenanceRules: [
        {
          ...base("01ARZ3NDEKTSV4RRFFQ69G5U01"),
          equipmentId: MACHINE,
          task: "Repack wheel bearings",
          everyMiles: 10000,
          active: true,
        },
      ],
    };
  });

  it("names the trigger that fired, and records the job from that line", async () => {
    const user = userEvent.setup();
    wrap(<EquipmentScreen equipmentId={MACHINE} propertyId={PROPERTY} actorId={ACTOR} />);

    // What is late is the news, with how late, and it leads what is coming up.
    const news = document.querySelector("[data-animal-news]")?.textContent ?? "";
    expect(news).toContain("Repack wheel bearings overdue");
    expect(news).toContain("by 30,000 miles");
    // The job is the likely thing to record, so it is the button filled in.
    expect(document.querySelector("[data-animal-actions] [data-lead]")?.textContent).toBe(
      "Serviced",
    );

    const coming = screen.getByRole("list", { name: "Coming up" });
    await user.click(within(coming).getByRole("button", { name: "Record Repack wheel bearings" }));
    const panel = screen.getByRole("dialog", { name: "Record work done" });
    // The rule's words, and the meter carried across so the interval counts
    // from what the gauge said rather than from memory.
    expect((within(panel).getByLabelText(/^Job/) as HTMLInputElement).value).toBe(
      "Repack wheel bearings",
    );
    expect((within(panel).getByLabelText(/^Miles at the time/) as HTMLInputElement).value).toBe(
      "40000",
    );
  });

  it("blanks an untouched meter figure when the work was done on another day (EQUIP-R6)", async () => {
    const user = userEvent.setup();
    wrap(<EquipmentScreen equipmentId={MACHINE} propertyId={PROPERTY} actorId={ACTOR} />);

    const coming = screen.getByRole("list", { name: "Coming up" });
    await user.click(within(coming).getByRole("button", { name: "Record Repack wheel bearings" }));
    const panel = within(screen.getByRole("dialog", { name: "Record work done" }));
    const miles = panel.getByLabelText(/^Miles at the time/) as HTMLInputElement;
    expect(miles.value).toBe("40000");

    // Today's meter is not last month's: the box empties, and the job reads
    // the meter off the reading nearest that day.
    const done = panel.getByLabelText(/^Done/);
    await user.clear(done);
    await user.type(done, "2026-03-01");
    expect(miles.value).toBe("");

    await user.click(panel.getByRole("button", { name: "Record service" }));
    expect(saved.created[0]).toMatchObject({ task: "Repack wheel bearings" });
    expect(saved.created[0]?.["miles"]).toBeUndefined();
    expect(saved.created[0]?.["hours"]).toBeUndefined();
  });

  it("keeps a meter figure somebody typed, whatever day is then chosen", async () => {
    const user = userEvent.setup();
    wrap(<EquipmentScreen equipmentId={MACHINE} propertyId={PROPERTY} actorId={ACTOR} />);

    const coming = screen.getByRole("list", { name: "Coming up" });
    await user.click(within(coming).getByRole("button", { name: "Record Repack wheel bearings" }));
    const panel = within(screen.getByRole("dialog", { name: "Record work done" }));
    const miles = panel.getByLabelText(/^Miles at the time/) as HTMLInputElement;
    await user.clear(miles);
    await user.type(miles, "38500");
    const done = panel.getByLabelText(/^Done/);
    await user.clear(done);
    await user.type(done, "2026-03-01");

    expect(miles.value).toBe("38500");
    await user.click(panel.getByRole("button", { name: "Record service" }));
    expect(saved.created[0]).toMatchObject({ miles: 38500 });
  });

  it("names the overdue job on the fleet row, not one that is weeks off (EQUIP-R7)", () => {
    // A months rule listed first and not yet due, and the bearings 30,000
    // miles late. The line under the name has to match the chip beside it.
    stored.current = {
      ...stored.current,
      maintenanceRules: [
        {
          ...base("01ARZ3NDEKTSV4RRFFQ69G5U00"),
          createdAt: new Date(),
          equipmentId: MACHINE,
          task: "Check the lights",
          everyMonths: 12,
          active: true,
        },
        ...(stored.current["maintenanceRules"] ?? []),
      ],
    };
    wrap(<FleetScreen propertyId={PROPERTY} actorId={ACTOR} />);

    const row = screen.getByText("Gooseneck trailer").closest("li") as HTMLElement;
    expect(row.textContent).toContain("1 overdue");
    expect(row.textContent).toContain("Repack wheel bearings");
    expect(row.textContent).not.toContain("Check the lights");
  });

  it("reads the meter in a side panel rather than a form above the readings", async () => {
    const user = userEvent.setup();
    wrap(<EquipmentScreen equipmentId={MACHINE} propertyId={PROPERTY} actorId={ACTOR} />);

    // The reading is a line of its history, and its ledger is one tap away.
    const past = screen.getByRole("list", { name: /^History for / });
    expect(within(past).getByText("40,000 miles")).toBeTruthy();
    const ledgers = screen.getByRole("group", { name: "Its ledgers and details" });
    expect(
      within(ledgers)
        .getAllByRole("button")
        .map((chip) => chip.textContent),
    ).toEqual(["Meters", "Maintenance", "Service log", "Fuel", "Papers", "Details"]);

    await user.click(screen.getByRole("button", { name: /Meter read/ }));
    const panel = screen.getByRole("dialog", { name: "Read the meter" });
    await user.type(within(panel).getByLabelText(/^Reading/), "41000");
    await user.click(within(panel).getByRole("button", { name: "Record reading" }));

    expect(saved.created[0]).toMatchObject({ equipmentId: MACHINE, value: 41000 });
  });

  it("still says the meter when something else is the news", () => {
    wrap(<EquipmentScreen equipmentId={MACHINE} propertyId={PROPERTY} actorId={ACTOR} />);
    // The overdue job leads, so the reading is said in the story under it.
    const story = document.querySelector("[data-animal-story]")?.textContent ?? "";
    expect(story).toContain("Odometer at 40,000 mi");
  });

  it("lists nothing as coming up for a machine that has been sold", () => {
    stored.current = {
      ...stored.current,
      equipment: (stored.current["equipment"] ?? []).map((machine) => ({
        ...(machine as object),
        status: "sold",
      })),
    };
    wrap(<EquipmentScreen equipmentId={MACHINE} propertyId={PROPERTY} actorId={ACTOR} />);
    expect(document.querySelector("[data-animal-news]")?.textContent).toContain("Sold");
    expect(screen.queryByRole("list", { name: "Coming up" })).toBeNull();
    expect(screen.getByText("Nothing coming up.")).toBeTruthy();
  });
});

describe("The supplies shelf", () => {
  it("says what is under its reorder point, with the count, in one line", () => {
    const item = "01ARZ3NDEKTSV4RRFFQ69G5S01" as Ulid;
    stored.current = {
      supplyItems: [
        {
          ...base(item),
          name: "Pine shavings",
          kind: "consumable",
          category: "general",
          unit: "bag",
          openingQty: 10,
          reorderThreshold: 4,
        },
      ],
      // Ten less seven is three, under four. Nothing stores the three.
      supplyUsage: [
        {
          ...base("01ARZ3NDEKTSV4RRFFQ69G5S02"),
          supplyItemId: item,
          quantity: 7,
          usedOn: new Date("2026-06-01T12:00:00"),
        },
      ],
    };
    wrap(<SuppliesScreen propertyId={PROPERTY} actorId={ACTOR} />);

    expect(screen.getByText("To reorder: Pine shavings (3 bag)")).toBeTruthy();
  });

  it("starts a use from the item's row on the shelf", async () => {
    const user = userEvent.setup();
    const item = "01ARZ3NDEKTSV4RRFFQ69G5S01" as Ulid;
    stored.current = {
      supplyItems: [
        {
          ...base(item),
          name: "Pine shavings",
          kind: "consumable",
          category: "general",
          unit: "bag",
          openingQty: 10,
        },
      ],
    };
    wrap(<SuppliesScreen propertyId={PROPERTY} actorId={ACTOR} />);

    await user.click(screen.getByRole("button", { name: "Record Pine shavings used" }));
    const panel = screen.getByRole("dialog", { name: "Record what was used" });
    expect((within(panel).getByLabelText(/^Item/) as HTMLSelectElement).value).toBe(item);
  });
});

describe("The feed shed", () => {
  it("records a purchase in a side panel", async () => {
    const user = userEvent.setup();
    const hay = "01ARZ3NDEKTSV4RRFFQ69G5F01" as Ulid;
    stored.current = {
      feedTypes: [
        {
          ...base(hay),
          name: "Grass hay",
          category: "hay",
          unit: "round_bale",
          reorderLeadDays: 7,
          active: true,
        },
      ],
    };
    window.history.replaceState(null, "", "/admin/feed#view=shed");
    wrap(<FeedScreen propertyId={PROPERTY} actorId={ACTOR} />);

    await user.click(screen.getAllByRole("button", { name: /Feed came/ })[0] as HTMLElement);
    const panel = screen.getByRole("dialog", { name: "Record a purchase" });
    await user.selectOptions(within(panel).getByLabelText(/^Feed/), hay);
    await user.type(within(panel).getByLabelText(/^Quantity/), "12");
    await user.type(within(panel).getByLabelText(/^Cost each/), "65");
    await user.click(within(panel).getByRole("button", { name: "Put it in the shed" }));

    expect(saved.created[0]).toMatchObject({ feedTypeId: hay, quantity: 12 });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
