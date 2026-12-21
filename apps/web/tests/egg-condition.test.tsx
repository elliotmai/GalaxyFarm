import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";
import type { EggDisposition, EggLog } from "@galaxy-farm/module-poultry";

/**
 * How eggs come in, and how they leave (POULTRY-R2, R13).
 *
 * A collection carries how many were cracked and how many dirty. Cracked ones
 * stay out of the basket and the kitchen; dirty ones count. Eggs given away or
 * sold say whether they were graded and washed. Made-up flocks only.
 */

const stored = vi.hoisted(() => ({
  current: {} as Record<string, readonly unknown[]>,
  writes: [] as { kind: string; id?: string; value: Record<string, unknown> }[],
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (input: Record<string, unknown>) => {
      stored.writes.push({ kind: "create", value: input });
      return { ok: true, value: { id: "01ARZ3NDEKTSV4RRFFQ69G5NEW", ...input } };
    },
    update: async (id: string, patch: Record<string, unknown>) => {
      stored.writes.push({ kind: "update", id, value: patch });
      return { ok: true, value: patch };
    },
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

const { ToastProvider, ConfirmProvider } = await import("@galaxy-farm/ui");
const { CollectPanel } =
  await import("../app/(admin)/admin/chickens/eggs/_components/collect-panel.js");
const { EggLogPanel } =
  await import("../app/(admin)/admin/chickens/eggs/_components/egg-log-panel.js");
const { BasketPanel } =
  await import("../app/(admin)/admin/chickens/eggs/_components/basket-panel.js");
const { DispositionsPanel } =
  await import("../app/(admin)/admin/chickens/eggs/_components/dispositions-panel.js");
const { conditionCount, describeCondition } =
  await import("../app/(admin)/admin/chickens/eggs/_components/egg-condition-fields.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const LOG = "01ARZ3NDEKTSV4RRFFQ69G5E01" as Ulid;
const GONE = "01ARZ3NDEKTSV4RRFFQ69G5D01" as Ulid;

const base = {
  propertyId: PROPERTY,
  createdAt: new Date("2026-08-01"),
  updatedAt: new Date("2026-08-01"),
};

const collection = (over: Partial<EggLog> = {}): EggLog =>
  ({
    ...base,
    id: LOG,
    collectedOn: new Date("2026-08-10T12:00:00"),
    total: 12,
    breakdown: [],
    ...over,
  }) as EggLog;

function wrap(node: React.ReactNode) {
  return render(
    <ToastProvider>
      <ConfirmProvider>{node}</ConfirmProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  stored.current = {};
  stored.writes = [];
});

describe("counting a basket", () => {
  it("saves how many were cracked and dirty with the count, and says so", async () => {
    const user = userEvent.setup();
    wrap(<CollectPanel flocks={[]} logs={[]} propertyId={PROPERTY} actorId={ACTOR} />);

    await user.click(screen.getByRole("button", { name: "Add 12" }));
    await user.click(screen.getByText(/^Cracked, dirty, breakdown and note/));
    await user.type(screen.getByLabelText(/^Cracked/), "2");
    await user.type(screen.getByLabelText(/^Dirty/), "3");
    await user.click(screen.getByRole("button", { name: "Log 12 eggs" }));

    expect(stored.writes).toHaveLength(1);
    // The count is every egg laid; the two figures ride along.
    expect(stored.writes[0]?.value).toMatchObject({ total: 12, cracked: 2, dirty: 3 });
    expect(await screen.findByText("12 eggs logged. 2 cracked, 3 dirty.")).toBeTruthy();
  });

  it("saves neither when neither was typed: the fast path is unchanged", async () => {
    const user = userEvent.setup();
    wrap(<CollectPanel flocks={[]} logs={[]} propertyId={PROPERTY} actorId={ACTOR} />);

    await user.click(screen.getByRole("button", { name: "Add 6" }));
    await user.click(screen.getByRole("button", { name: "Log 6 eggs" }));

    expect(stored.writes[0]?.value).toMatchObject({ total: 6 });
    expect(stored.writes[0]?.value["cracked"]).toBeUndefined();
    expect(stored.writes[0]?.value["dirty"]).toBeUndefined();
  });

  it("starts the next basket with no cracked or dirty carried over", async () => {
    const user = userEvent.setup();
    wrap(<CollectPanel flocks={[]} logs={[]} propertyId={PROPERTY} actorId={ACTOR} />);

    await user.click(screen.getByRole("button", { name: "Add 12" }));
    await user.click(screen.getByText(/^Cracked, dirty, breakdown and note/));
    await user.type(screen.getByLabelText(/^Cracked/), "2");
    await user.click(screen.getByRole("button", { name: "Log 12 eggs" }));

    expect((screen.getByLabelText(/^Cracked/) as HTMLInputElement).value).toBe("");
  });
});

describe("the egg log", () => {
  it("says how a collection came in on its row", () => {
    wrap(
      <EggLogPanel
        logs={[collection({ cracked: 2, dirty: 3 })]}
        flocks={[]}
        loading={false}
        propertyId={PROPERTY}
        actorId={ACTOR}
      />,
    );

    const row = within(screen.getByRole("list", { name: "Egg collections" })).getByRole("listitem");
    expect(row.textContent).toContain("2 cracked, 3 dirty");
  });

  it("opens the two counts in the editor, and clearing one takes it off the record", async () => {
    const user = userEvent.setup();
    wrap(
      <EggLogPanel
        logs={[collection({ cracked: 2, dirty: 3 })]}
        flocks={[]}
        loading={false}
        propertyId={PROPERTY}
        actorId={ACTOR}
      />,
    );

    await user.click(screen.getByRole("button", { name: /^Edit 12 eggs on/ }));
    const panel = within(screen.getByRole("dialog"));
    expect((panel.getByLabelText(/^Cracked/) as HTMLInputElement).value).toBe("2");
    expect((panel.getByLabelText(/^Dirty/) as HTMLInputElement).value).toBe("3");

    await user.clear(panel.getByLabelText(/^Cracked/));
    await user.clear(panel.getByLabelText(/^Dirty/));
    await user.type(panel.getByLabelText(/^Dirty/), "1");
    await user.click(panel.getByRole("button", { name: "Save changes" }));

    expect(stored.writes[0]).toMatchObject({ kind: "update", id: LOG });
    expect(stored.writes[0]?.value).toMatchObject({ total: 12, dirty: 1 });
    // Sent as undefined, not left out: that is what clears the field.
    expect("cracked" in (stored.writes[0]?.value ?? {})).toBe(true);
    expect(stored.writes[0]?.value["cracked"]).toBeUndefined();
  });
});

describe("the basket", () => {
  it("says what was left out beside the day's count", () => {
    wrap(
      <BasketPanel
        logs={[collection({ cracked: 2, dirty: 3 })]}
        basket={10}
        propertyId={PROPERTY}
        actorId={ACTOR}
      />,
    );

    const day = within(screen.getByRole("list", { name: "Collected by day" })).getByRole(
      "listitem",
    );
    expect(day.textContent).toContain("12 eggs");
    expect(day.textContent).toContain("2 cracked");
    // Dirty eggs are washed and count, so the basket says nothing about them.
    expect(day.textContent).not.toContain("dirty");
    expect(screen.getByText(/10 eggs now/)).toBeTruthy();
  });

  it("says nothing extra on a day with no cracked eggs", () => {
    wrap(<BasketPanel logs={[collection()]} basket={12} propertyId={PROPERTY} actorId={ACTOR} />);
    const day = within(screen.getByRole("list", { name: "Collected by day" })).getByRole(
      "listitem",
    );
    expect(day.textContent).not.toContain("cracked");
  });
});

describe("eggs that leave", () => {
  function leaving(dispositions: readonly EggDisposition[] = []) {
    return wrap(
      <DispositionsPanel
        dispositions={dispositions}
        contacts={[]}
        loading={false}
        propertyId={PROPERTY}
        actorId={ACTOR}
      />,
    );
  }

  it("asks graded and washed only of eggs given away or sold", async () => {
    const user = userEvent.setup();
    leaving();
    await user.click(screen.getByRole("button", { name: /Log where some went/ }));
    const panel = within(screen.getByRole("dialog"));

    // Kept is the default: nobody grades their own breakfast.
    expect(panel.queryByLabelText("Graded")).toBeNull();
    expect(panel.queryByLabelText("Washed")).toBeNull();

    await user.selectOptions(panel.getByLabelText(/What happened/), "given");
    expect(panel.getByLabelText("Graded")).toBeTruthy();
    expect(panel.getByLabelText("Washed")).toBeTruthy();
  });

  it("saves the mark that was ticked on a sale, and nothing for the box left alone", async () => {
    const user = userEvent.setup();
    leaving();
    await user.click(screen.getByRole("button", { name: /Log where some went/ }));
    const panel = within(screen.getByRole("dialog"));

    await user.selectOptions(panel.getByLabelText(/What happened/), "sold");
    await user.click(panel.getByLabelText("Washed"));
    await user.click(panel.getByRole("button", { name: "Log it" }));

    expect(stored.writes[0]?.value).toMatchObject({ kind: "sold", quantity: 12, washed: true });
    // An unticked box is no claim: nobody said these were not graded.
    expect(stored.writes[0]?.value["graded"]).toBeUndefined();
  });

  it("saves neither on a gift when neither box was touched", async () => {
    const user = userEvent.setup();
    leaving();
    await user.click(screen.getByRole("button", { name: /Log where some went/ }));
    const panel = within(screen.getByRole("dialog"));

    await user.selectOptions(panel.getByLabelText(/What happened/), "given");
    await user.click(panel.getByRole("button", { name: "Log it" }));

    expect(stored.writes[0]?.value).toMatchObject({ kind: "given" });
    expect(stored.writes[0]?.value["graded"]).toBeUndefined();
    expect(stored.writes[0]?.value["washed"]).toBeUndefined();
  });

  it("puts neither on eggs that were kept, even after the boxes were ticked", async () => {
    const user = userEvent.setup();
    leaving();
    await user.click(screen.getByRole("button", { name: /Log where some went/ }));
    const panel = within(screen.getByRole("dialog"));

    await user.selectOptions(panel.getByLabelText(/What happened/), "given");
    await user.click(panel.getByLabelText("Graded"));
    await user.selectOptions(panel.getByLabelText(/What happened/), "kept");
    await user.click(panel.getByRole("button", { name: "Log it" }));

    expect(stored.writes[0]?.value).toMatchObject({ kind: "kept" });
    expect(stored.writes[0]?.value["graded"]).toBeUndefined();
    expect(stored.writes[0]?.value["washed"]).toBeUndefined();
  });

  it("says what was marked on the row, and nothing on an entry with no mark", () => {
    const sold = {
      ...base,
      id: GONE,
      disposedOn: new Date("2026-08-10T12:00:00"),
      quantity: 12,
      kind: "sold",
      graded: true,
      washed: true,
    } as EggDisposition;
    const old = { ...sold, id: "01ARZ3NDEKTSV4RRFFQ69G5D02" as Ulid, kind: "given" } as Record<
      string,
      unknown
    >;
    delete old["graded"];
    delete old["washed"];
    leaving([sold, old as unknown as EggDisposition]);

    const rows = within(screen.getByRole("list", { name: "Egg dispositions" })).getAllByRole(
      "listitem",
    );
    const soldRow = rows.find((row) => row.textContent?.includes("Sold"));
    const givenRow = rows.find((row) => row.textContent?.includes("Given away"));
    expect(soldRow?.textContent).toContain("graded, washed");
    expect(soldRow?.textContent).not.toContain("ungraded");
    expect(givenRow?.textContent).not.toMatch(/graded|washed/);
  });

  it("opens an entry with its boxes as saved", async () => {
    const user = userEvent.setup();
    leaving([
      {
        ...base,
        id: GONE,
        disposedOn: new Date("2026-08-10T12:00:00"),
        quantity: 12,
        kind: "sold",
        graded: true,
        washed: false,
      } as EggDisposition,
    ]);

    await user.click(screen.getByRole("button", { name: /^Edit Sold 12/ }));
    const panel = within(screen.getByRole("dialog"));
    expect((panel.getByLabelText("Graded") as HTMLInputElement).checked).toBe(true);
    expect((panel.getByLabelText("Washed") as HTMLInputElement).checked).toBe(false);
  });

  it("keeps an old entry unsaid when it is edited and the boxes are left alone", async () => {
    const user = userEvent.setup();
    // Saved before the boxes existed: nobody said either way.
    leaving([
      {
        ...base,
        id: GONE,
        disposedOn: new Date("2026-08-10T12:00:00"),
        quantity: 12,
        kind: "given",
      } as EggDisposition,
    ]);

    await user.click(screen.getByRole("button", { name: /^Edit Given away 12/ }));
    const panel = within(screen.getByRole("dialog"));
    await user.type(panel.getByLabelText(/^Note/), "For the neighbors");
    await user.click(panel.getByRole("button", { name: "Save changes" }));

    // An unticked box nobody touched is not a "no".
    expect(stored.writes[0]).toMatchObject({ kind: "update", id: GONE });
    expect(stored.writes[0]?.value).toMatchObject({ notes: "For the neighbors" });
    expect(stored.writes[0]?.value["graded"]).toBeUndefined();
    expect(stored.writes[0]?.value["washed"]).toBeUndefined();
  });

  it("takes a box ticked on an old entry, and leaves the other unsaid", async () => {
    const user = userEvent.setup();
    leaving([
      {
        ...base,
        id: GONE,
        disposedOn: new Date("2026-08-10T12:00:00"),
        quantity: 12,
        kind: "given",
      } as EggDisposition,
    ]);

    await user.click(screen.getByRole("button", { name: /^Edit Given away 12/ }));
    const panel = within(screen.getByRole("dialog"));
    await user.click(panel.getByLabelText("Washed"));
    await user.click(panel.getByRole("button", { name: "Save changes" }));

    expect(stored.writes[0]?.value).toMatchObject({ washed: true });
    expect(stored.writes[0]?.value["graded"]).toBeUndefined();
  });

  it("takes a mark off the record when its box is unticked", async () => {
    const user = userEvent.setup();
    leaving([
      {
        ...base,
        id: GONE,
        disposedOn: new Date("2026-08-10T12:00:00"),
        quantity: 12,
        kind: "sold",
        graded: true,
        washed: true,
      } as EggDisposition,
    ]);

    await user.click(screen.getByRole("button", { name: /^Edit Sold 12/ }));
    const panel = within(screen.getByRole("dialog"));
    await user.click(panel.getByLabelText("Graded"));
    await user.click(panel.getByRole("button", { name: "Save changes" }));

    // Sent as undefined, not left out: that is what clears the field.
    expect("graded" in (stored.writes[0]?.value ?? {})).toBe(true);
    expect(stored.writes[0]?.value["graded"]).toBeUndefined();
    expect(stored.writes[0]?.value).toMatchObject({ washed: true });
  });

  it("says nothing about grading on eggs that were kept", () => {
    leaving([
      {
        ...base,
        id: GONE,
        disposedOn: new Date("2026-08-10T12:00:00"),
        quantity: 12,
        kind: "kept",
        graded: true,
        washed: true,
      } as EggDisposition,
    ]);

    const row = within(screen.getByRole("list", { name: "Egg dispositions" })).getByRole(
      "listitem",
    );
    expect(row.textContent).not.toMatch(/graded|washed/);
  });
});

describe("the two counts as typed", () => {
  it("reads blank and zero as none, and passes anything else through to be checked", () => {
    expect(conditionCount("")).toBeUndefined();
    expect(conditionCount("  ")).toBeUndefined();
    expect(conditionCount("0")).toBeUndefined();
    expect(conditionCount("3")).toBe(3);
    // Not a whole egg: left for the schema to refuse with its own words.
    expect(conditionCount("1.5")).toBe(1.5);
  });

  it("describes only what was noted", () => {
    expect(describeCondition({ cracked: 2, dirty: 3 })).toBe("2 cracked, 3 dirty");
    expect(describeCondition({ cracked: 1 })).toBe("1 cracked");
    expect(describeCondition({ cracked: 0, dirty: undefined })).toBeUndefined();
  });

  it("sets the count on hand by writing the difference", async () => {
    const user = userEvent.setup();
    wrap(<BasketPanel logs={[collection()]} basket={12} propertyId={PROPERTY} actorId={ACTOR} />);

    await user.type(screen.getByLabelText(/Set how many are on hand/), "30");
    await user.click(screen.getByRole("button", { name: "Set count" }));

    await waitFor(() => expect(stored.writes).toHaveLength(1));
    expect(stored.writes[0]?.value).toMatchObject({ total: 18 });
  });

  it("takes eggs out when the real count is lower", async () => {
    const user = userEvent.setup();
    wrap(<BasketPanel logs={[collection()]} basket={12} propertyId={PROPERTY} actorId={ACTOR} />);

    await user.type(screen.getByLabelText(/Set how many are on hand/), "5");
    await user.click(screen.getByRole("button", { name: "Set count" }));

    await waitFor(() => expect(stored.writes).toHaveLength(1));
    expect(stored.writes[0]?.value).toMatchObject({ kind: "kept", quantity: 7 });
  });
});
