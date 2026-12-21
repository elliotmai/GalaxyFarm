import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import { feedingChoreId, startOfDay, type Ulid } from "@galaxy-farm/core";

/**
 * Farm › Feed: Today, Plan and Shed (spec §5.3).
 *
 * These pin that each segment does its one job through the write path that
 * already existed — the tick is the kiosk's `toggleChore` row, Adjust opens
 * the cattle screen's plan editor on any species, and Restock is the purchase
 * form already on that feed — and that the old logs are still reachable.
 */

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
}));

const saved = vi.hoisted(() => ({
  created: [] as Record<string, unknown>[],
  updated: [] as { id: string; patch: Record<string, unknown> }[],
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (input: Record<string, unknown>) => {
      saved.created.push(input);
      return { ok: true, value: { id: "01ARZ3NDEKTSV4RRFFQ69G5Z99", ...input } };
    },
    update: async (id: string, patch: Record<string, unknown>) => {
      saved.updated.push({ id, patch });
      return { ok: true, value: { id, ...patch } };
    },
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/feed",
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}));

const { FeedScreen } = await import("../app/(admin)/admin/feed/_components/feed-screen.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const HAY = "01ARZ3NDEKTSV4RRFFQ69G5F01" as Ulid;
const BISCUIT = "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid;
const PLAN = "01ARZ3NDEKTSV4RRFFQ69G5P01" as Ulid;
const PEPPER = "01ARZ3NDEKTSV4RRFFQ69G5A02" as Ulid;

const base = (id: string) => ({
  id: id as Ulid,
  propertyId: PROPERTY,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
});

/** A horse on half a round bale a day, with two bales in the shed: four days. */
function farm(extra: Record<string, readonly unknown[]> = {}) {
  stored.current = {
    feedTypes: [
      {
        ...base(HAY),
        name: "Grass hay",
        category: "hay",
        unit: "round_bale",
        reorderLeadDays: 7,
        active: true,
      },
    ],
    feedPurchases: [
      {
        ...base("01ARZ3NDEKTSV4RRFFQ69G5B01"),
        feedTypeId: HAY,
        quantity: 2,
        unitCost: { cents: 6500 },
        purchasedOn: new Date(),
      },
    ],
    animals: [
      {
        ...base(BISCUIT),
        name: "Biscuit",
        species: "horse",
        sex: "female",
        status: "active",
        ownership: "owned",
      },
    ],
    feedingPlans: [
      {
        ...base(PLAN),
        name: "Biscuit's hay",
        species: "horse",
        animalIds: [BISCUIT],
        flockIds: [],
        portion: "each",
        active: true,
        lines: [
          {
            feedTypeId: HAY,
            amount: { amount: 0.5, unit: "round_bale" },
            frequency: "once_daily",
            timeOfDay: "morning",
          },
        ],
      },
    ],
    ...extra,
  };
}

/** A second horse, for rations that feed more than one. */
function pepper() {
  return {
    ...base(PEPPER),
    name: "Pepper",
    species: "horse",
    sex: "female",
    status: "active",
    ownership: "owned",
  };
}

function wrap(children: React.ReactNode) {
  return render(
    <ToastProvider>
      <ConfirmProvider>{children}</ConfirmProvider>
    </ToastProvider>,
  );
}

/** The segment is read from the hash (`view=`), so a test opens on one that way. */
function openFeed(view: "today" | "plan" | "shed") {
  window.history.replaceState(
    null,
    "",
    view === "today" ? "/admin/feed" : `/admin/feed#view=${view}`,
  );
  return wrap(<FeedScreen propertyId={PROPERTY} actorId={ACTOR} />);
}

beforeEach(() => {
  saved.created = [];
  saved.updated = [];
  stored.current = {};
});

describe("Farm › Feed › Today", () => {
  it("ticks a feeding through the kiosk's write: a completed row keyed to the trip", async () => {
    const user = userEvent.setup();
    farm();
    wrap(<FeedScreen propertyId={PROPERTY} actorId={ACTOR} />);

    expect(screen.getByRole("tab", { name: "Today" }).getAttribute("aria-selected")).toBe("true");
    const tick = screen.getByRole("button", { name: /Fed: Morning feed · Biscuit's hay/ });
    expect(tick.getAttribute("aria-pressed")).toBe("false");
    await user.click(tick);

    expect(saved.created[0]).toMatchObject({
      sourceKey: feedingChoreId(
        { place: { kind: "plan", planId: PLAN }, timeOfDay: "morning" },
        startOfDay(new Date()),
      ),
      completedBy: ACTOR,
    });
    expect(saved.created[0]?.["completedAt"]).toBeInstanceOf(Date);
  });

  it("says who ticked a done feeding, and un-ticks it", async () => {
    const user = userEvent.setup();
    const key = feedingChoreId(
      { place: { kind: "plan", planId: PLAN }, timeOfDay: "morning" },
      startOfDay(new Date()),
    );
    const at = new Date();
    farm({
      tasks: [
        {
          ...base("01ARZ3NDEKTSV4RRFFQ69G5T01"),
          sourceKey: key,
          title: "Morning feed · Biscuit's hay",
          dueAt: at,
          completedAt: at,
          completedBy: ACTOR,
          animalId: BISCUIT,
        },
      ],
    });
    wrap(<FeedScreen propertyId={PROPERTY} actorId={ACTOR} />);

    const list = screen.getByRole("list", { name: "Today's feedings" });
    expect(within(list).getByText(/Done by you/)).toBeTruthy();
    const tick = within(list).getByRole("button", { name: /Fed: / });
    expect(tick.getAttribute("aria-pressed")).toBe("true");

    await user.click(tick);
    expect(saved.updated[0]).toEqual({
      id: "01ARZ3NDEKTSV4RRFFQ69G5T01",
      patch: { completedAt: undefined, completedBy: undefined },
    });
  });
});

describe("Farm › Feed › Plan", () => {
  it("shows every species' plans and adjusts one in the shared editor", async () => {
    const user = userEvent.setup();
    farm();
    wrap(<FeedScreen propertyId={PROPERTY} actorId={ACTOR} />);

    await user.click(screen.getByRole("tab", { name: "Plan" }));
    const horses = screen.getByRole("region", { name: "Horses plans" });
    const card = within(horses).getByRole("article", { name: "Biscuit's hay" });
    expect(within(card).getByText("Biscuit")).toBeTruthy();
    expect(within(card).getByText("Grass hay")).toBeTruthy();
    expect(within(card).getByText("0.5 round bale")).toBeTruthy();

    await user.click(within(card).getByRole("button", { name: "Adjust Biscuit's hay" }));
    const panel = screen.getByRole("dialog", { name: "Edit Biscuit's hay" });
    // A horse: every species can be written here, unlike the cattle's page.
    expect((within(panel).getByLabelText(/^Feeds/) as HTMLSelectElement).value).toBe("horse");
    expect((within(panel).getByLabelText("Biscuit") as HTMLInputElement).checked).toBe(true);

    await user.click(within(panel).getByRole("button", { name: "Save changes" }));
    expect(saved.updated[0]).toMatchObject({
      id: PLAN,
      patch: { species: "horse", animalIds: [BISCUIT] },
    });
  });

  it("keeps everybody on a plan for all of them together when it is adjusted", async () => {
    const user = userEvent.setup();
    farm();
    const plans = stored.current["feedingPlans"] as Record<string, unknown>[];
    stored.current = {
      ...stored.current,
      animals: [...(stored.current["animals"] ?? []), pepper()],
      feedingPlans: [{ ...plans[0], animalIds: [BISCUIT, PEPPER], portion: "total" }],
    };
    openFeed("plan");

    const card = screen.getByRole("article", { name: "Biscuit's hay" });
    expect(within(card).getByText("Biscuit and Pepper")).toBeTruthy();
    expect(within(card).getByText("Together")).toBeTruthy();

    await user.click(within(card).getByRole("button", { name: "Adjust Biscuit's hay" }));
    const panel = screen.getByRole("dialog", { name: "Edit Biscuit's hay" });
    expect((within(panel).getByLabelText("Pepper") as HTMLInputElement).checked).toBe(true);

    await user.click(within(panel).getByRole("button", { name: "Save changes" }));
    expect(saved.updated[0]).toMatchObject({
      id: PLAN,
      patch: { animalIds: [BISCUIT, PEPPER], portion: "total" },
    });
  });

  it("writes one plan for several animals of one kind, with where and what it goes in", async () => {
    const user = userEvent.setup();
    farm();
    stored.current = {
      ...stored.current,
      animals: [...(stored.current["animals"] ?? []), pepper()],
    };
    openFeed("plan");

    await user.click(screen.getAllByRole("button", { name: /Add feeding plan/ })[0] as HTMLElement);
    const panel = screen.getByRole("dialog", { name: "Add feeding plan" });
    await user.type(within(panel).getByLabelText(/^Plan name/), "Morning hay");
    await user.selectOptions(within(panel).getByLabelText(/^Feeds/), "horse");
    await user.click(within(panel).getByLabelText("Biscuit"));
    await user.click(within(panel).getByLabelText("Pepper"));
    await user.selectOptions(within(panel).getByLabelText(/^Feed(?!s)/), HAY);
    await user.type(within(panel).getByLabelText(/^Amount/), "0.5");
    await user.selectOptions(within(panel).getByLabelText(/^Fed from/), "hay_net");
    await user.click(within(panel).getByRole("button", { name: "Add feeding plan" }));

    expect(saved.created[0]).toMatchObject({
      name: "Morning hay",
      species: "horse",
      animalIds: [BISCUIT, PEPPER],
      portion: "each",
      lines: [expect.objectContaining({ feedTypeId: HAY, receptacle: "hay_net" })],
    });
  });

  it("offers only the feeds the species eats", async () => {
    const user = userEvent.setup();
    farm();
    stored.current = {
      ...stored.current,
      feedTypes: [
        ...(stored.current["feedTypes"] as unknown[]),
        {
          ...base("01ARZ3NDEKTSV4RRFFQ69G5K01"),
          name: "Crickets",
          category: "live_insects",
          unit: "each",
          reorderLeadDays: 3,
          active: true,
        },
      ],
    };
    openFeed("plan");

    await user.click(screen.getAllByRole("button", { name: /Add feeding plan/ })[0] as HTMLElement);
    const panel = screen.getByRole("dialog", { name: "Add feeding plan" });
    await user.selectOptions(within(panel).getByLabelText(/^Feeds/), "horse");
    const feed = within(panel).getByLabelText(/^Feed(?!s)/);
    expect(within(feed).queryByRole("option", { name: /Crickets/ })).toBeNull();

    await user.selectOptions(within(panel).getByLabelText(/^Feeds/), "reptile");
    expect(
      within(within(panel).getByLabelText(/^Feed(?!s)/)).getByRole("option", { name: /Crickets/ }),
    ).toBeTruthy();
  });
});

describe("Farm › Feed › Shed", () => {
  it("says when a low feed runs out and restocks it with the purchase form prefilled", async () => {
    const user = userEvent.setup();
    farm();
    openFeed("shed");

    const shed = screen.getByRole("list", { name: "In the shed" });
    expect(within(shed).getByText(/2 round bales · runs out/)).toBeTruthy();

    await user.click(within(shed).getByRole("button", { name: "Feed came: Grass hay" }));
    const panel = screen.getByRole("dialog", { name: "Record a purchase" });
    expect((within(panel).getByLabelText(/^Feed/) as HTMLSelectElement).value).toBe(HAY);
  });

  it("offers New feed when the shed already has feed in it", async () => {
    const user = userEvent.setup();
    farm();
    openFeed("shed");

    await user.click(screen.getByRole("button", { name: "New feed" }));
    const panel = screen.getByRole("dialog", { name: "New feed" });
    await user.type(within(panel).getByLabelText(/^Name/), "Sweet feed");
    // The lead time is not required: blank is a week.
    await user.clear(within(panel).getByLabelText(/^Reorder lead/));
    await user.click(within(panel).getByRole("button", { name: "New feed" }));

    expect(saved.created[0]).toMatchObject({ name: "Sweet feed", reorderLeadDays: 7 });
  });

  it("records a purchase with no price as unpriced, not as $0", async () => {
    const user = userEvent.setup();
    farm();
    openFeed("shed");

    const shed = screen.getByRole("list", { name: "In the shed" });
    await user.click(within(shed).getByRole("button", { name: "Feed came: Grass hay" }));
    const panel = screen.getByRole("dialog", { name: "Record a purchase" });
    expect((within(panel).getByLabelText(/^Cost each/) as HTMLInputElement).required).toBe(false);
    await user.type(within(panel).getByLabelText(/^Quantity/), "3");
    await user.click(within(panel).getByRole("button", { name: "Put it in the shed" }));

    expect(saved.created[0]).toMatchObject({ feedTypeId: HAY, quantity: 3 });
    expect(saved.created[0]?.["unitCost"]).toBeUndefined();
  });

  it("says an unpriced purchase has no price, and counts it in the shed", async () => {
    const user = userEvent.setup();
    farm();
    const purchases = stored.current["feedPurchases"] as Record<string, unknown>[];
    stored.current = {
      ...stored.current,
      feedPurchases: [{ ...purchases[0], unitCost: undefined }],
    };
    openFeed("shed");

    const shed = screen.getByRole("list", { name: "In the shed" });
    expect(within(shed).getByText(/2 round bale/)).toBeTruthy();

    await user.click(screen.getByText("History"));
    const list = screen.getByRole("list", { name: "Feed purchases" });
    expect(within(list).getByText("no price")).toBeTruthy();
    expect(within(list).queryByText(/\$0/)).toBeNull();

    await user.click(screen.getByRole("tab", { name: "Cost per head" }));
    expect(screen.getByText(/No cost yet/)).toBeTruthy();
    expect(screen.getAllByText("Missing a cost").length).toBeGreaterThan(0);
    expect(screen.queryByText(/\$0\.00/)).toBeNull();
  });

  it("keeps the purchase and count logs behind History", async () => {
    const user = userEvent.setup();
    farm();
    openFeed("shed");

    await user.click(screen.getByText("History"));
    const history = screen.getByRole("tablist", { name: "Feed history" });
    expect(within(history).getByRole("tab", { name: "Purchases" })).toBeTruthy();
    expect(within(history).getByRole("tab", { name: "Used and counted" })).toBeTruthy();
    expect(screen.getByRole("list", { name: "Feed purchases" })).toBeTruthy();
  });
});

describe("Farm › Feed › one part per segment", () => {
  beforeEach(() => window.history.replaceState(null, "", "/admin/feed"));
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("writes one keyed view part for each tap, and never a second bare one", async () => {
    wrap(<FeedScreen propertyId={PROPERTY} actorId={ACTOR} />);
    await userEvent.click(screen.getByRole("tab", { name: "Plan" }));
    expect(window.location.hash).toBe("#view=plan");
    await userEvent.click(screen.getByRole("tab", { name: "Shed" }));
    expect(window.location.hash).toBe("#view=shed");
    await userEvent.click(screen.getByRole("tab", { name: "Today" }));
    expect(window.location.hash).toBe("");
  });

  it("carries an earlier bare #plan over into the view part, and reads ?tab= too", () => {
    window.history.replaceState(null, "", "/admin/feed#plan");
    wrap(<FeedScreen propertyId={PROPERTY} actorId={ACTOR} />);
    expect(window.location.hash).toBe("#view=plan");
    expect(screen.getByRole("tab", { name: "Plan" })).toHaveAttribute("aria-selected", "true");
  });

  it("opens on ?tab=shed when the hash names nothing, and takes the query off", () => {
    window.history.replaceState(null, "", "/admin/feed?tab=shed");
    wrap(<FeedScreen propertyId={PROPERTY} actorId={ACTOR} />);
    expect(window.location.search).toBe("");
    expect(window.location.hash).toBe("#view=shed");
    expect(screen.getByRole("tab", { name: "Shed" })).toHaveAttribute("aria-selected", "true");
  });
});
