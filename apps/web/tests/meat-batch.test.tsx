import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { z } from "zod";

import { fromDollars, type Contact, type Ulid } from "@galaxy-farm/core";
import type { MeatBatch } from "@galaxy-farm/module-poultry";

import {
  batchChip,
  batchFacts,
  batchLine,
  batchNumbers,
  batchPlanLines,
} from "../lib/meat-batch.js";

/**
 * Meat birds (POULTRY-R15, R16, R17).
 *
 * One batch from the chick order to what came back from the processor, with
 * the yield and the cost of a bird worked out. The saves go through the real
 * schema here, so what the form refuses is what the app refuses. Made-up
 * batches and people only.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
/** May 10, 2027, in the morning. */
const NOW = new Date(2027, 4, 10, 9);

const stored = vi.hoisted(() => ({
  current: {} as Record<string, readonly unknown[]>,
  /** The stores still being read off the device. */
  loading: [] as string[],
}));
const writes = vi.hoisted(() => ({
  created: [] as Record<string, unknown>[],
  updated: [] as Record<string, unknown>[],
  removed: [] as string[],
  restored: [] as string[],
  /** What the next save is refused with, when a test wants one refused. */
  refuse: undefined as unknown,
  /** True when the device's own store is to throw in place of answering. */
  throws: false,
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({
    records: stored.current[store] ?? [],
    loading: stored.loading.includes(store),
  }),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: (store: string, _entity: string, schema: z.ZodType<unknown>) => {
    const stamp = {
      propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FP1",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const check = (record: Record<string, unknown>) => {
      const parsed = schema.safeParse(record);
      return parsed.success
        ? undefined
        : { ok: false, error: { kind: "validation", issues: parsed.error.issues } };
    };
    return {
      create: async (input: Record<string, unknown>) => {
        const refused = check({ id: "01ARZ3NDEKTSV4RRFFQ69G5GZZ", ...stamp, ...input });
        if (refused !== undefined) return refused;
        writes.created.push({ store, ...input });
        return { ok: true, value: input };
      },
      update: async (id: string, patch: Record<string, unknown>) => {
        if (writes.throws) throw new Error("The local store is not ready yet");
        if (writes.refuse !== undefined) return { ok: false, error: writes.refuse };
        const before = (stored.current[store] ?? []).find(
          (record) => (record as { id: string }).id === id,
        ) as Record<string, unknown>;
        const refused = check({ ...before, ...patch });
        if (refused !== undefined) return refused;
        writes.updated.push({ store, id, ...patch });
        return { ok: true, value: patch };
      },
      remove: async (id: string) => {
        writes.removed.push(id);
        return { ok: true, value: {} };
      },
      restoreRecord: async (id: string) => {
        writes.restored.push(id);
        return { ok: true, value: {} };
      },
    };
  },
}));

const { ToastProvider, ConfirmProvider } = await import("@galaxy-farm/ui");
const { MeatScreen } =
  await import("../app/(admin)/admin/chickens/meat/_components/meat-screen.js");
const { BLANK_BATCH, batchProblems } =
  await import("../app/(admin)/admin/chickens/meat/_components/batch-editor.js");

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5G${String(n).padStart(2, "0")}` as Ulid;
/** A typed day, stored the way the form stores one: midday, local. */
const day = (month: number, date: number) => new Date(2027, month - 1, date, 12);
const base = { propertyId: PROPERTY, createdAt: day(1, 1), updatedAt: day(1, 1) };

const batch = (over: Partial<MeatBatch> = {}): MeatBatch => ({
  ...base,
  id: id(1),
  name: "Spring broilers",
  ordered: 25,
  ...over,
});

/** The requirement's own example. */
const FINISHED = batch({
  id: id(2),
  name: "Fall broilers",
  arrivedOn: day(2, 1),
  processOn: day(3, 29),
  processed: 25,
  liveWeightLb: 430,
  dressedWeightLb: 330,
  chickCost: fromDollars(60),
  feedCost: fromDollars(120),
  processingCost: fromDollars(40),
});

const GROWING = batch({ arrivedOn: day(4, 6), processOn: day(6, 1), breed: "Cornish cross" });

const contact = (n: number, name: string, tags: Contact["tags"]): Contact =>
  ({ ...base, id: id(n), name, tags, phones: [], emails: [] }) as Contact;
const PROCESSOR = contact(50, "Hollow Creek Poultry", ["processor"]);
const NEIGHBOR = contact(51, "Dana Whitfield", ["friend_family"]);

function open() {
  render(
    <ToastProvider>
      <ConfirmProvider>
        <MeatScreen propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  writes.created = [];
  writes.updated = [];
  writes.removed = [];
  writes.restored = [];
  writes.refuse = undefined;
  writes.throws = false;
  stored.loading = [];
  stored.current = { meatBatches: [], contacts: [PROCESSOR, NEIGHBOR] };
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a batch said in words", () => {
  it("leads a finished batch with the yield and the cost, which a phone must not cut off", () => {
    expect(batchLine(FINISHED, NOW)).toBe(
      "77% yield · $8.80 a bird · $0.67 a lb · 25 processed · 330 lb dressed · Mar 29, 2027",
    );
    expect(batchLine(FINISHED, NOW, "Hollow Creek Poultry")).toMatch(
      / · Mar 29, 2027 · Hollow Creek Poultry$/,
    );
    expect(batchChip(FINISHED, NOW)).toBeUndefined();
  });

  it("says how many of the birds made it when some did not", () => {
    expect(batchLine(batch({ received: 26, deadOnArrival: 1, processed: 23 }), NOW)).toBe(
      "23 of 25 processed",
    );
  });

  it("gives a growing batch its week and the days to the processor", () => {
    expect(batchLine(GROWING, NOW)).toBe(
      "25 birds · processing Jun 1, 2027, in 22 days · Cornish cross",
    );
    // Arrived Apr 6, so May 10 is day 34: the fifth week.
    expect(batchChip(GROWING, NOW)).toEqual({ tone: "calm", label: "Week 5" });
    expect(batchChip(batch({ arrivedOn: day(5, 10) }), NOW)).toEqual({
      tone: "calm",
      label: "Week 1",
    });
    // Day 6 is still the first week, and day 7 starts the second.
    expect(batchChip(batch({ arrivedOn: day(5, 4) }), NOW)?.label).toBe("Week 1");
    expect(batchChip(batch({ arrivedOn: day(5, 3) }), NOW)?.label).toBe("Week 2");
    expect(batchLine(batch({ arrivedOn: day(4, 6), processOn: day(5, 11) }), NOW)).toContain(
      "processing May 11, 2027, tomorrow",
    );
    expect(batchLine(batch({ arrivedOn: day(4, 6), processOn: day(5, 10) }), NOW)).toContain(
      "processing May 10, 2027, today",
    );
    expect(batchLine(batch({ arrivedOn: day(4, 6) }), NOW)).toBe(
      "25 birds · no processing day yet",
    );
    // The processor is the place the birds go, so it comes before the breed.
    expect(batchLine(GROWING, NOW, "Hollow Creek Poultry")).toBe(
      "25 birds · processing Jun 1, 2027, in 22 days · Hollow Creek Poultry · Cornish cross",
    );
  });

  it("gives a planned batch the day the chicks are due, worked back when it was not typed", () => {
    expect(batchLine(batch({ processOn: day(8, 2) }), NOW)).toBe(
      "25 chicks · due by Jun 7, 2027 · processing Aug 2, 2027",
    );
    expect(batchLine(batch({ arrivedOn: day(6, 14), processOn: day(8, 2) }), NOW)).toBe(
      "25 chicks · arrive Jun 14, 2027 · processing Aug 2, 2027",
    );
    expect(batchLine(batch({ ordered: 1 }), NOW)).toBe("1 chick · no arrival day yet");
    expect(batchChip(batch(), NOW)).toEqual({ tone: "neutral", label: "Planned" });
  });

  it("flags a batch whose processing day has gone by with no count", () => {
    const late = batch({ arrivedOn: day(3, 1), processOn: day(5, 3) });
    expect(batchChip(late, NOW)).toEqual({ tone: "danger", label: "Past its day" });
    expect(batchLine(late, NOW)).toBe(
      "Processing day was May 3, 2027 · enter the count and the weights",
    );
    // Who to ring about it is on the row.
    expect(batchLine(late, NOW, "Hollow Creek Poultry")).toBe(
      "Processing day was May 3, 2027 · enter the count and the weights · Hollow Creek Poultry",
    );
  });

  it("works the numbers: the yield, the weight a bird, and the cost a bird and a pound", () => {
    expect(batchNumbers(FINISHED)).toEqual([
      "Dressed yield 77%.",
      "17.2 lb live and 13.2 lb dressed a bird.",
      "Cost $220.00: $8.80 a bird, $0.67 a dressed pound, $0.51 a live pound.",
    ]);
    expect(batchNumbers(batch())).toEqual([]);
    expect(batchNumbers(batch({ chickCost: fromDollars(60) }))).toEqual(["Cost so far $60.00."]);
  });

  it("works the plan back from the processing day, and drops what is already settled", () => {
    expect(batchPlanLines(batch({ processOn: day(8, 2) }), NOW)).toEqual([
      "Chicks here by Jun 7, 2027, 8 weeks before processing. The brooder starts that day.",
      "Out of the brooder about Jun 21, 2027, at 2 weeks old.",
      "Order feed to be here by Jun 7, 2027: about 375 lb to finish them, 15 lb a bird.",
    ]);
    expect(
      batchPlanLines(
        batch({ processOn: day(8, 2), arrivedOn: day(6, 14), movedOutOn: day(6, 28) }),
        NOW,
      ),
    ).toEqual([
      "They will be 7 weeks old on the processing day.",
      "Order feed to be here by Jun 14, 2027: about 375 lb to finish them, 15 lb a bird.",
    ]);
    // An arrival day that no longer fits the processing day shows as an odd age.
    expect(batchPlanLines(batch({ processOn: day(8, 2), arrivedOn: day(7, 28) }), NOW)[0]).toBe(
      "They will be 5 days old on the processing day.",
    );
    expect(batchPlanLines(batch({ processOn: day(8, 12), arrivedOn: day(6, 21) }), NOW)[0]).toBe(
      "They will be 7 weeks and 3 days old on the processing day.",
    );
    // Two weeks in the brooder would run past the processing day: no such line.
    expect(batchPlanLines(batch({ processOn: day(8, 2), arrivedOn: day(7, 25) }), NOW)).toEqual([
      "They will be 1 week and 1 day old on the processing day.",
      "Order feed to be here by Jul 25, 2027: about 375 lb to finish them, 15 lb a bird.",
    ]);
    expect(batchPlanLines(batch(), NOW)).toEqual([]);
    expect(batchPlanLines(FINISHED, NOW)).toEqual([]);
  });

  it("never gives a day that has gone by as something to do", () => {
    // Growing: the chicks came in April, so nothing is left to order by a day.
    expect(batchPlanLines(GROWING, NOW)).toEqual([
      "They will be 8 weeks old on the processing day.",
      "Feed: about 375 lb to finish them, 15 lb a bird.",
    ]);
    // Booked too late for eight weeks: said, with no day to act on.
    expect(batchPlanLines(batch({ processOn: day(6, 1) }), NOW)).toEqual([
      "For 8 weeks to grow, the chicks had to be here by Apr 6, 2027. That day has gone by.",
      "Feed: about 375 lb to finish them, 15 lb a bird.",
    ]);
    // The arrival day is today: still a day to be ready for.
    expect(batchPlanLines(batch({ processOn: day(7, 5) }), NOW)[0]).toBe(
      "Chicks here by May 10, 2027, 8 weeks before processing. The brooder starts that day.",
    );
    // The processing day itself has gone by: no plan is left.
    expect(batchPlanLines(batch({ arrivedOn: day(3, 1), processOn: day(5, 3) }), NOW)).toEqual([]);
  });

  it("gives no arrival day that falls before the day the chicks are ordered", () => {
    expect(batchPlanLines(batch({ orderedOn: day(6, 10), processOn: day(8, 2) }), NOW)).toEqual([
      "For 8 weeks to grow, the chicks have to be here by Jun 7, 2027. That is before the day they are ordered. Change a day or the weeks.",
      "Feed: about 375 lb to finish them, 15 lb a bird.",
    ]);
    // Ordered and arriving the same day is a feed-store pickup, and fits.
    expect(batchPlanLines(batch({ orderedOn: day(6, 7), processOn: day(8, 2) }), NOW)[0]).toBe(
      "Chicks here by Jun 7, 2027, 8 weeks before processing. The brooder starts that day.",
    );
    // An arrival day typed in is the schema's to refuse, not the plan's.
    expect(
      batchPlanLines(
        batch({ orderedOn: day(6, 10), arrivedOn: day(6, 14), processOn: day(8, 2) }),
        NOW,
      )[0],
    ).toBe("They will be 7 weeks old on the processing day.");
  });

  it("says so when the processing day is before the chicks arrive", () => {
    expect(batchPlanLines(batch({ arrivedOn: day(7, 20), processOn: day(7, 10) }), NOW)).toEqual([
      "The processing day is before the day the chicks arrive. Change one of them.",
    ]);
  });

  it("takes an absurd amount without falling over, and says what is wrong with it", () => {
    const draft = { ...BLANK_BATCH, name: "Spring broilers", ordered: "25" };
    expect(batchProblems(draft)).toEqual({ fields: {}, general: [] });
    expect(batchProblems({ ...draft, feedCost: "1e307" }).fields).toEqual({
      feedCost: "Enter an amount under $1,000,000",
    });
    expect(batchProblems({ ...draft, chickCost: "12.345" }).fields).toEqual({
      chickCost: "Enter dollars and cents, like 12.34",
    });
    expect(batchProblems({ ...draft, chickCost: "0.07", feedCost: "19.99" }).fields).toEqual({});
    // Too small to be a cent: refused, where rounding would save it as $0.00.
    expect(batchProblems({ ...draft, chickCost: "0.000000005" }).fields).toEqual({
      chickCost: "Enter dollars and cents, like 12.34",
    });
    expect(batchProblems({ ...draft, chickCost: "0" }).fields).toEqual({});
  });

  it("counts the batches by where they stand", () => {
    expect(batchFacts([], NOW)).toBe("");
    expect(batchFacts([GROWING, FINISHED, batch()], NOW)).toBe(
      "1 growing · 1 planned · 1 finished",
    );
    expect(batchFacts([batch({ processOn: day(5, 3) })], NOW)).toBe("1 past the processing day");
  });
});

describe("the Meat birds screen", () => {
  it("says there is no batch yet and offers to start one", async () => {
    const user = userEvent.setup();
    open();

    expect(screen.getByRole("heading", { level: 1, name: "Meat birds" })).toBeInTheDocument();
    expect(screen.getByText("No batch of meat birds yet")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start the first batch" }));
    expect(screen.getByRole("dialog", { name: "Start a batch" })).toBeInTheDocument();
  });

  it("lists what is growing above what is finished, with the numbers on the row", () => {
    stored.current = { ...stored.current, meatBatches: [FINISHED, GROWING] };
    open();

    const now = within(screen.getByRole("list", { name: "Batches not finished" }));
    expect(now.getByRole("button", { name: "Edit Spring broilers" })).toHaveTextContent("Week 5");

    const done = within(screen.getByRole("list", { name: "Finished batches" }));
    const row = done.getByRole("button", { name: "Edit Fall broilers" });
    expect(row).toHaveTextContent("77% yield");
    expect(row).toHaveTextContent("$8.80 a bird");
    expect(screen.getByText("1 growing · 1 finished")).toBeInTheDocument();
  });

  it("names the processor on the row, and keeps a batch past its day in the first list", () => {
    const late = batch({
      id: id(3),
      name: "Late broilers",
      arrivedOn: day(3, 1),
      processOn: day(5, 3),
    });
    stored.current = {
      ...stored.current,
      meatBatches: [{ ...GROWING, processorId: PROCESSOR.id }, late],
    };
    open();

    const now = within(screen.getByRole("list", { name: "Batches not finished" }));
    expect(now.getByRole("button", { name: "Edit Spring broilers" })).toHaveTextContent(
      "Hollow Creek Poultry",
    );
    const lateRow = now.getByRole("button", { name: "Edit Late broilers" });
    expect(lateRow).toHaveTextContent("Past its day");
    // The name says what the row opens; the rest is read out as its description.
    expect(lateRow).toHaveAccessibleDescription(/Processing day was May 3, 2027.*Past its day/);
    // What needs doing soonest leads.
    expect(now.getAllByRole("button").map((row) => row.getAttribute("aria-label"))).toEqual([
      "Edit Late broilers",
      "Edit Spring broilers",
    ]);
  });

  it("starts a batch from a name and a count", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Start the first batch" }));
    const form = within(screen.getByRole("dialog"));

    await user.type(form.getByLabelText(/^Name/), "Spring broilers");
    await user.type(form.getByLabelText(/^Chicks ordered/), "25");
    await user.click(form.getByRole("button", { name: "Start the batch" }));

    await vi.waitFor(() => expect(writes.created).toHaveLength(1));
    expect(writes.created[0]).toMatchObject({
      store: "meatBatches",
      name: "Spring broilers",
      ordered: 25,
    });
    // A blank is nothing: no empty strings and no zeros written.
    expect(writes.created[0]?.["breed"]).toBeUndefined();
    expect(writes.created[0]?.["processed"]).toBeUndefined();
    expect(writes.created[0]?.["feedCost"]).toBeUndefined();
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("refuses a batch with no name or count and says which", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Start the first batch" }));
    const form = within(screen.getByRole("dialog"));

    await user.click(form.getByRole("button", { name: "Start the batch" }));

    expect(await form.findByText("Name the batch")).toBeInTheDocument();
    expect(form.getByText("Say how many chicks")).toBeInTheDocument();
    expect(writes.created).toEqual([]);
    // The buttons stay at the foot of the form, so focus goes to what is wrong.
    expect(form.getByLabelText(/^Name/)).toHaveFocus();

    // A field put right loses its message without another save.
    await user.type(form.getByLabelText(/^Name/), "Spring broilers");
    expect(form.queryByText("Name the batch")).toBeNull();
    expect(form.getByText("Say how many chicks")).toBeInTheDocument();
    await user.type(form.getByLabelText(/^Chicks ordered/), "25");
    expect(form.queryByText("Say how many chicks")).toBeNull();
  });

  it("flags nothing while a blank form is still being filled in", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Start the first batch" }));
    const form = within(screen.getByRole("dialog"));

    await user.type(form.getByLabelText(/^Breed/), "Cornish cross");
    expect(form.queryByText("Name the batch")).toBeNull();
    expect(form.queryByText("Say how many chicks")).toBeNull();
  });

  it("shows 77% for 25 processed at 430 lb live and 330 lb dressed, and the cost of 60, 120 and 40", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Start the first batch" }));
    const form = within(screen.getByRole("dialog"));

    await user.type(form.getByLabelText(/^Name/), "Fall broilers");
    await user.type(form.getByLabelText(/^Chicks ordered/), "25");
    await user.type(form.getByLabelText(/^Birds processed/), "25");
    await user.type(form.getByLabelText(/^Live weight/), "430");
    await user.type(form.getByLabelText(/^Dressed weight/), "330");
    await user.type(form.getByLabelText(/^Chicks \(\$\)/), "60");
    await user.type(form.getByLabelText(/^Feed \(\$\)/), "120");
    await user.type(form.getByLabelText(/^Processing \(\$\)/), "40");

    const sums = form.getByText("What it comes to").closest("[role=status]") as HTMLElement;
    expect(sums).toHaveTextContent("Dressed yield 77%.");
    expect(sums).toHaveTextContent(
      "Cost $220.00: $8.80 a bird, $0.67 a dressed pound, $0.51 a live pound.",
    );

    await user.click(form.getByRole("button", { name: "Start the batch" }));
    await vi.waitFor(() => expect(writes.created).toHaveLength(1));
    expect(writes.created[0]).toMatchObject({
      processed: 25,
      liveWeightLb: 430,
      dressedWeightLb: 330,
      chickCost: { cents: 6000 },
      feedCost: { cents: 12000 },
      processingCost: { cents: 4000 },
    });
  });

  it("works the days back from the processing day and fills the blanks when asked", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Start the first batch" }));
    const form = within(screen.getByRole("dialog"));

    await user.type(form.getByLabelText(/^Chicks ordered/), "25");
    expect(form.queryByText(/^Working back from/)).toBeNull();

    await user.type(form.getByLabelText(/^Processing day/), "2027-08-02");
    const plan = form
      .getByText("Working back from Aug 2, 2027")
      .closest("[role=status]") as HTMLElement;
    expect(plan).toHaveTextContent("Chicks here by Jun 7, 2027, 8 weeks before processing.");
    expect(plan).toHaveTextContent("Out of the brooder about Jun 21, 2027, at 2 weeks old.");
    expect(plan).toHaveTextContent(
      "Order feed to be here by Jun 7, 2027: about 375 lb to finish them, 15 lb a bird.",
    );
    expect(within(plan).getByRole("link", { name: /Penn State Extension/ })).toHaveAttribute(
      "href",
      "https://extension.psu.edu/a-quick-guide-to-raising-pastured-broilers",
    );

    // Six weeks instead of eight moves the chicks two weeks later.
    await user.type(form.getByLabelText(/^Weeks to grow/), "6");
    expect(plan).toHaveTextContent("Chicks here by Jun 21, 2027, 6 weeks before processing.");

    await user.click(within(plan).getByRole("button", { name: "Use these days" }));
    expect(form.getByLabelText(/^Chicks arrive/)).toHaveValue("2027-06-21");
    expect(form.getByLabelText(/^Out of the brooder/)).toHaveValue("2027-07-05");
    // Both days are settled now, so there is nothing left to fill.
    expect(form.queryByRole("button", { name: "Use these days" })).toBeNull();
    expect(plan).toHaveTextContent("They will be 6 weeks old on the processing day.");

    // The processor moves the day: the days already filled stay, and the plan
    // says what that makes of them.
    await user.clear(form.getByLabelText(/^Processing day/));
    await user.type(form.getByLabelText(/^Processing day/), "2027-08-12");
    expect(form.getByLabelText(/^Chicks arrive/)).toHaveValue("2027-06-21");
    expect(
      form.getByText("Working back from Aug 12, 2027").closest("[role=status]"),
    ).toHaveTextContent("They will be 7 weeks and 3 days old on the processing day.");
  });

  it("makes no plan from weeks it would refuse, and says so once the box is left", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Start the first batch" }));
    const form = within(screen.getByRole("dialog"));
    const weeks = form.getByLabelText(/^Weeks to grow/);

    await user.type(form.getByLabelText(/^Chicks ordered/), "25");
    await user.type(form.getByLabelText(/^Processing day/), "2027-08-02");
    expect(form.getByText("Working back from Aug 2, 2027")).toBeInTheDocument();

    // One week is not a plan, and eight beside a box that says one would be
    // read as one. But 1 may be the start of 12, so nothing is flagged yet.
    await user.type(weeks, "1");
    expect(form.queryByText(/^Working back from/)).toBeNull();
    expect(form.queryByRole("button", { name: "Use these days" })).toBeNull();
    expect(form.queryByText("Four weeks or more")).toBeNull();
    expect(weeks).not.toBeInvalid();

    await user.tab();
    expect(form.getByText("Four weeks or more")).toBeInTheDocument();
    expect(weeks).toBeInvalid();
    // No save was tried, so nothing else is flagged yet.
    expect(form.queryByText("Name the batch")).toBeNull();

    await user.type(weeks, "0");
    expect(form.queryByText("Four weeks or more")).toBeNull();
    expect(
      form.getByText("Working back from Aug 2, 2027").closest("[role=status]"),
    ).toHaveTextContent("Chicks here by May 24, 2027, 10 weeks before processing.");
  });

  it("makes no plan while the weeks box holds text that is no number", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Start the first batch" }));
    const form = within(screen.getByRole("dialog"));
    const weeks = form.getByLabelText(/^Weeks to grow/);

    await user.type(form.getByLabelText(/^Chicks ordered/), "25");
    await user.type(form.getByLabelText(/^Processing day/), "2027-08-02");
    expect(form.getByText("Working back from Aug 2, 2027")).toBeInTheDocument();

    // A browser keeps the text on show and hands back a blank, with no change
    // to the value. The test bed never does, so it is said for it.
    Object.defineProperty(weeks, "validity", { configurable: true, value: { badInput: true } });
    fireEvent.input(weeks);
    expect(form.queryByText(/^Working back from/)).toBeNull();

    await user.click(weeks);
    await user.tab();
    expect(form.getByText("Enter a whole number, like 24")).toBeInTheDocument();

    // Rubbed out, the plan is back on eight weeks.
    Reflect.deleteProperty(weeks, "validity");
    fireEvent.input(weeks);
    expect(form.getByText("Working back from Aug 2, 2027")).toBeInTheDocument();
    expect(form.queryByText("Enter a whole number, like 24")).toBeNull();
  });

  it("offers no fill that would put the days out of order", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Start the first batch" }));
    const form = within(screen.getByRole("dialog"));

    await user.type(form.getByLabelText(/^Chicks ordered/), "25");
    await user.type(form.getByLabelText(/^Processing day/), "2027-08-02");
    expect(form.getByRole("button", { name: "Use these days" })).toBeInTheDocument();

    // Ordered after the day the plan has the chicks arriving.
    await user.type(form.getByLabelText(/^Ordered on/), "2027-06-10");
    expect(form.queryByRole("button", { name: "Use these days" })).toBeNull();
    expect(
      form.getByText("Working back from Aug 2, 2027").closest("[role=status]"),
    ).toHaveTextContent("That is before the day they are ordered.");
    await user.clear(form.getByLabelText(/^Ordered on/));
    expect(form.getByRole("button", { name: "Use these days" })).toBeInTheDocument();

    // A brooder day before the day the plan has the chicks arriving.
    await user.type(form.getByLabelText(/^Out of the brooder/), "2027-06-01");
    expect(form.queryByRole("button", { name: "Use these days" })).toBeNull();

    // Chicks eight days before processing: two weeks in the brooder do not fit.
    await user.clear(form.getByLabelText(/^Out of the brooder/));
    await user.type(form.getByLabelText(/^Chicks arrive/), "2027-07-25");
    const plan = form
      .getByText("Working back from Aug 2, 2027")
      .closest("[role=status]") as HTMLElement;
    expect(plan).toHaveTextContent("They will be 1 week and 1 day old on the processing day.");
    expect(plan).not.toHaveTextContent("Out of the brooder");
    expect(form.queryByRole("button", { name: "Use these days" })).toBeNull();
  });

  it("keeps a day already typed when it fills the other", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Start the first batch" }));
    const form = within(screen.getByRole("dialog"));

    await user.type(form.getByLabelText(/^Chicks ordered/), "25");
    await user.type(form.getByLabelText(/^Processing day/), "2027-08-02");
    await user.type(form.getByLabelText(/^Chicks arrive/), "2027-06-10");
    await user.click(form.getByRole("button", { name: "Use these days" }));

    expect(form.getByLabelText(/^Chicks arrive/)).toHaveValue("2027-06-10");
    expect(form.getByLabelText(/^Out of the brooder/)).toHaveValue("2027-06-24");
  });

  it("offers only the people tagged Processor, and says so when there are none", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Start the first batch" }));
    let form = within(screen.getByRole("dialog"));

    const pick = form.getByLabelText(/^Processor/);
    expect(
      within(pick)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Not recorded", "Hollow Creek Poultry"]);
    await user.type(form.getByLabelText(/^Name/), "Spring broilers");
    await user.type(form.getByLabelText(/^Chicks ordered/), "25");
    await user.selectOptions(pick, PROCESSOR.id);
    await user.click(form.getByRole("button", { name: "Start the batch" }));
    await vi.waitFor(() => expect(writes.created).toHaveLength(1));
    expect(writes.created[0]).toMatchObject({ processorId: PROCESSOR.id });

    stored.current = { meatBatches: [], contacts: [NEIGHBOR] };
    await user.click(screen.getByRole("button", { name: "Start the first batch" }));
    form = within(screen.getByRole("dialog"));
    expect(form.getByText("No one in People is tagged Processor yet.")).toBeInTheDocument();
  });

  it("opens a batch with what it holds, and emptying a box takes the value off", async () => {
    const user = userEvent.setup();
    stored.current = { ...stored.current, meatBatches: [FINISHED] };
    open();
    await user.click(screen.getByRole("button", { name: "Edit Fall broilers" }));
    const form = within(screen.getByRole("dialog", { name: "Edit Fall broilers" }));

    expect(form.getByLabelText(/^Name/)).toHaveValue("Fall broilers");
    expect(form.getByLabelText(/^Chicks arrive/)).toHaveValue("2027-02-01");
    expect(form.getByLabelText(/^Processing day/)).toHaveValue("2027-03-29");
    expect(form.getByLabelText(/^Feed \(\$\)/)).toHaveValue(120);
    // Finished, so there is no plan left to work back.
    expect(form.queryByText(/^Working back from/)).toBeNull();

    await user.clear(form.getByLabelText(/^Feed \(\$\)/));
    await user.clear(form.getByLabelText(/^Dressed weight/));
    await user.type(form.getByLabelText(/^Dressed weight/), "320");
    await user.click(form.getByRole("button", { name: "Save changes" }));

    await vi.waitFor(() => expect(writes.updated).toHaveLength(1));
    const patch = writes.updated[0] as Record<string, unknown>;
    expect(patch).toMatchObject({ store: "meatBatches", id: FINISHED.id, dressedWeightLb: 320 });
    // The key is there and undefined, which is what clears a field on an edit.
    expect("feedCost" in patch).toBe(true);
    expect(patch["feedCost"]).toBeUndefined();
    // Only what was changed is sent, so nothing entered elsewhere since is put back.
    expect(Object.keys(patch).sort()).toEqual(["dressedWeightLb", "feedCost", "id", "store"]);
  });

  it("sends a changed day as that day, and writes nothing when nothing was changed", async () => {
    const user = userEvent.setup();
    stored.current = { ...stored.current, meatBatches: [FINISHED] };
    open();
    await user.click(screen.getByRole("button", { name: "Edit Fall broilers" }));
    let form = within(screen.getByRole("dialog"));

    await user.click(form.getByRole("button", { name: "Save changes" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writes.updated).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Edit Fall broilers" }));
    form = within(screen.getByRole("dialog"));
    await user.clear(form.getByLabelText(/^Chicks arrive/));
    await user.type(form.getByLabelText(/^Chicks arrive/), "2027-02-02");
    await user.click(form.getByRole("button", { name: "Save changes" }));

    await vi.waitFor(() => expect(writes.updated).toHaveLength(1));
    const patch = writes.updated[0] as Record<string, unknown>;
    expect(Object.keys(patch).sort()).toEqual(["arrivedOn", "id", "store"]);
    expect(patch["arrivedOn"]).toEqual(day(2, 2));
  });

  it("refuses an amount it cannot keep to the cent, in place of rounding it away", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Start the first batch" }));
    const form = within(screen.getByRole("dialog"));

    await user.type(form.getByLabelText(/^Name/), "Spring broilers");
    await user.type(form.getByLabelText(/^Chicks ordered/), "25");
    await user.type(form.getByLabelText(/^Chicks \(\$\)/), "1.005");
    await user.type(form.getByLabelText(/^Feed \(\$\)/), "2000000");
    await user.click(form.getByRole("button", { name: "Start the batch" }));

    expect(await form.findByText("Enter dollars and cents, like 12.34")).toBeInTheDocument();
    expect(form.getByText("Enter an amount under $1,000,000")).toBeInTheDocument();
    expect(form.getByLabelText(/^Chicks \(\$\)/)).toHaveFocus();
    expect(writes.created).toEqual([]);

    await user.clear(form.getByLabelText(/^Chicks \(\$\)/));
    await user.type(form.getByLabelText(/^Chicks \(\$\)/), "19.99");
    await user.clear(form.getByLabelText(/^Feed \(\$\)/));
    await user.click(form.getByRole("button", { name: "Start the batch" }));
    await vi.waitFor(() => expect(writes.created).toHaveLength(1));
    expect(writes.created[0]).toMatchObject({ chickCost: { cents: 1999 } });
    expect(writes.created[0]?.["feedCost"]).toBeUndefined();
  });

  it("puts what the schema refuses under the field it is about", async () => {
    const user = userEvent.setup();
    stored.current = { ...stored.current, meatBatches: [FINISHED] };
    open();
    await user.click(screen.getByRole("button", { name: "Edit Fall broilers" }));
    const form = within(screen.getByRole("dialog"));

    await user.clear(form.getByLabelText(/^Dressed weight/));
    await user.type(form.getByLabelText(/^Dressed weight/), "500");
    await user.clear(form.getByLabelText(/^Processing day/));
    await user.type(form.getByLabelText(/^Processing day/), "2027-01-15");
    await user.click(form.getByRole("button", { name: "Save changes" }));

    expect(
      await form.findByText("Dressed weight cannot be more than live weight"),
    ).toBeInTheDocument();
    expect(
      form.getByText("Processing comes after the chicks arrive and leave the brooder"),
    ).toBeInTheDocument();
    expect(writes.updated).toEqual([]);
    // Still open, with what was typed.
    expect(form.getByLabelText(/^Dressed weight/)).toHaveValue(500);
  });

  it("says so in the form when the batch is gone, and keeps saying it while the form is typed in", async () => {
    const user = userEvent.setup();
    stored.current = { ...stored.current, meatBatches: [FINISHED] };
    writes.refuse = { kind: "not-found", entity: "meatBatches", id: FINISHED.id };
    open();
    await user.click(screen.getByRole("button", { name: "Edit Fall broilers" }));
    const form = within(screen.getByRole("dialog"));

    await user.type(form.getByLabelText(/^Notes/), "y");
    await user.click(form.getByRole("button", { name: "Save changes" }));

    const said = (await form.findByText("This batch was not saved")).closest(
      "[role=alert]",
    ) as HTMLElement;
    expect(said).toHaveTextContent("This batch is no longer here.");
    // Not under the name, which has nothing wrong with it.
    expect(form.getByLabelText(/^Name/)).not.toHaveAccessibleDescription(/no longer here/);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Typing does not bring the batch back, so the line stays until the next try.
    await user.type(form.getByLabelText(/^Notes/), "x");
    expect(said).toHaveTextContent("This batch is no longer here.");
  });

  it("says a save failed when the device's store threw in place of answering", async () => {
    const user = userEvent.setup();
    stored.current = { ...stored.current, meatBatches: [FINISHED] };
    writes.throws = true;
    open();
    await user.click(screen.getByRole("button", { name: "Edit Fall broilers" }));
    const form = within(screen.getByRole("dialog"));

    await user.type(form.getByLabelText(/^Notes/), "y");
    await user.click(form.getByRole("button", { name: "Save changes" }));

    expect(await form.findByText("Could not save. Try again.")).toBeInTheDocument();
    expect(form.getByLabelText(/^Notes/)).toHaveValue("y");
    // The button is live again, and the next try goes through.
    writes.throws = false;
    await user.click(form.getByRole("button", { name: "Save changes" }));
    await vi.waitFor(() => expect(writes.updated).toHaveLength(1));
  });

  it("says to refresh when a save is refused for a field the form does not have", async () => {
    const user = userEvent.setup();
    stored.current = { ...stored.current, meatBatches: [FINISHED] };
    writes.refuse = { kind: "validation", issues: [] };
    open();
    await user.click(screen.getByRole("button", { name: "Edit Fall broilers" }));
    const form = within(screen.getByRole("dialog"));

    await user.type(form.getByLabelText(/^Notes/), "y");
    await user.click(form.getByRole("button", { name: "Save changes" }));

    expect(
      await form.findByText(
        "Something in this batch could not be saved. Refresh the page and try again.",
      ),
    ).toBeInTheDocument();
  });

  it("refuses a number box the browser could not read, in place of clearing what was stored", async () => {
    const user = userEvent.setup();
    stored.current = { ...stored.current, meatBatches: [FINISHED] };
    open();
    await user.click(screen.getByRole("button", { name: "Edit Fall broilers" }));
    const form = within(screen.getByRole("dialog"));
    const birds = form.getByLabelText(/^Birds processed/);
    const live = form.getByLabelText(/^Live weight/);
    const feed = form.getByLabelText(/^Feed \(\$\)/);

    // A browser hands back a blank for text it cannot read as a number, and
    // says so only here. The test bed never does, so it is said for it.
    const unreadable = { configurable: true, value: { badInput: true } };
    for (const box of [birds, live, feed]) {
      await user.clear(box);
      Object.defineProperty(box, "validity", unreadable);
    }
    await user.click(form.getByRole("button", { name: "Save changes" }));

    // Each box says what it takes.
    expect(await form.findByText("Enter a whole number, like 24")).toBeInTheDocument();
    expect(form.getByText("Enter a number, like 24 or 24.5")).toBeInTheDocument();
    expect(form.getByText("Enter an amount, like 12.34")).toBeInTheDocument();
    expect(birds).toHaveFocus();
    expect(writes.updated).toEqual([]);

    // Typed again, the message goes.
    Reflect.deleteProperty(live, "validity");
    await user.type(live, "430");
    expect(form.queryByText("Enter a number, like 24 or 24.5")).toBeNull();
    expect(form.getByText("Enter a whole number, like 24")).toBeInTheDocument();
  });

  it("says a save failed when it was refused for a reason no field explains", async () => {
    const user = userEvent.setup();
    stored.current = { ...stored.current, meatBatches: [FINISHED] };
    writes.refuse = { kind: "invariant", message: "internal detail" };
    open();
    await user.click(screen.getByRole("button", { name: "Edit Fall broilers" }));
    const form = within(screen.getByRole("dialog"));

    await user.type(form.getByLabelText(/^Notes/), "y");
    await user.click(form.getByRole("button", { name: "Save changes" }));

    expect(await form.findByText("Could not save. Try again.")).toBeInTheDocument();
    expect(form.queryByText("internal detail")).toBeNull();
  });

  it("says a sign-in may not change batches when that is why", async () => {
    const user = userEvent.setup();
    stored.current = { ...stored.current, meatBatches: [FINISHED] };
    writes.refuse = { kind: "forbidden", capability: "records.write" };
    open();
    await user.click(screen.getByRole("button", { name: "Edit Fall broilers" }));
    const form = within(screen.getByRole("dialog"));

    await user.type(form.getByLabelText(/^Notes/), "x");
    await user.click(form.getByRole("button", { name: "Save changes" }));

    expect(
      await form.findByText("This sign-in is not allowed to change batches."),
    ).toBeInTheDocument();
    expect(writes.updated).toEqual([]);
  });

  it("drops the plan once the count processed is typed, and for a processing day gone by", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Start the first batch" }));
    const form = within(screen.getByRole("dialog"));

    await user.type(form.getByLabelText(/^Chicks ordered/), "25");
    await user.type(form.getByLabelText(/^Processing day/), "2027-08-02");
    expect(form.getByText("Working back from Aug 2, 2027")).toBeInTheDocument();

    await user.type(form.getByLabelText(/^Birds processed/), "25");
    expect(form.queryByText(/^Working back from/)).toBeNull();
    expect(form.queryByRole("button", { name: "Use these days" })).toBeNull();

    await user.clear(form.getByLabelText(/^Birds processed/));
    await user.clear(form.getByLabelText(/^Processing day/));
    await user.type(form.getByLabelText(/^Processing day/), "2027-05-01");
    expect(form.queryByText(/^Working back from/)).toBeNull();
  });

  it("offers no day to fill in that has already gone by", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Start the first batch" }));
    const form = within(screen.getByRole("dialog"));

    await user.type(form.getByLabelText(/^Chicks ordered/), "25");
    // Three weeks out: eight weeks back from it was in April.
    await user.type(form.getByLabelText(/^Processing day/), "2027-06-01");

    const plan = form
      .getByText("Working back from Jun 1, 2027")
      .closest("[role=status]") as HTMLElement;
    expect(plan).toHaveTextContent(
      "For 8 weeks to grow, the chicks had to be here by Apr 6, 2027. That day has gone by.",
    );
    expect(form.queryByRole("button", { name: "Use these days" })).toBeNull();

    // The chicks came on a day typed in, and were out of the brooder weeks ago.
    await user.type(form.getByLabelText(/^Chicks arrive/), "2027-04-06");
    expect(plan).toHaveTextContent("They will be 8 weeks old on the processing day.");
    expect(plan).not.toHaveTextContent("Out of the brooder");
    expect(form.queryByRole("button", { name: "Use these days" })).toBeNull();
  });

  it("shows a processor who is no longer in People, so they can be taken off", async () => {
    const user = userEvent.setup();
    stored.current = {
      ...stored.current,
      meatBatches: [{ ...GROWING, processorId: id(60) }],
    };
    open();
    await user.click(screen.getByRole("button", { name: "Edit Spring broilers" }));
    const form = within(screen.getByRole("dialog"));

    const pick = form.getByLabelText(/^Processor/);
    expect(pick).toHaveValue(id(60));
    expect(
      within(pick)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Not recorded", "Hollow Creek Poultry", "No longer in People"]);
    expect(
      form.getByText("This processor is no longer in People. Pick another, or Not recorded."),
    ).toBeInTheDocument();

    await user.selectOptions(pick, "");
    // Once it is off, the option that stood for it goes too.
    expect(
      within(pick)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Not recorded", "Hollow Creek Poultry"]);
    await user.click(form.getByRole("button", { name: "Save changes" }));

    await vi.waitFor(() => expect(writes.updated).toHaveLength(1));
    const patch = writes.updated[0] as Record<string, unknown>;
    expect("processorId" in patch).toBe(true);
    expect(patch["processorId"]).toBeUndefined();
  });

  it("keeps a processor on the batch in the processor picker after the tag has come off them", async () => {
    const user = userEvent.setup();
    stored.current = {
      ...stored.current,
      meatBatches: [{ ...GROWING, processorId: NEIGHBOR.id }],
    };
    open();
    await user.click(screen.getByRole("button", { name: "Edit Spring broilers" }));
    const pick = within(screen.getByRole("dialog")).getByLabelText(/^Processor/);

    expect(pick).toHaveValue(NEIGHBOR.id);
    expect(
      within(pick)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Not recorded", "Hollow Creek Poultry", "Dana Whitfield"]);
    expect(
      screen.getByText(
        "This one is no longer tagged Processor in People. Keep them, or pick another.",
      ),
    ).toBeInTheDocument();
  });

  it("calls nobody gone while People is still being read", async () => {
    const user = userEvent.setup();
    stored.current = { meatBatches: [{ ...GROWING, processorId: PROCESSOR.id }], contacts: [] };
    stored.loading = ["contacts"];
    open();
    await user.click(screen.getByRole("button", { name: "Edit Spring broilers" }));
    const form = within(screen.getByRole("dialog"));

    expect(form.queryByText(/no longer in People/i)).toBeNull();
    expect(form.queryByRole("option", { name: "No longer in People" })).toBeNull();
    // The one on the batch is kept, under a name that says why it has none yet.
    const pick = form.getByLabelText(/^Processor/);
    expect(pick).toHaveValue(PROCESSOR.id);
    expect(
      within(pick)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Not recorded", "Reading People…"]);
    expect(pick).toHaveAccessibleDescription("Reading People…");
    // Held until People is read: the only other choice would take them off.
    expect(pick).toBeDisabled();
  });

  it("does not say nobody is tagged Processor while People is still being read", async () => {
    const user = userEvent.setup();
    stored.current = { meatBatches: [], contacts: [] };
    stored.loading = ["contacts"];
    open();
    await user.click(screen.getByRole("button", { name: "Start the first batch" }));
    const form = within(screen.getByRole("dialog"));

    const pick = form.getByLabelText(/^Processor/);
    expect(pick).toHaveAccessibleDescription("Reading People…");
    expect(form.queryByText("No one in People is tagged Processor yet.")).toBeNull();
    // Nothing is on the batch to lose, so the picker is not held.
    expect(pick).toBeEnabled();
  });

  it("keeps the form and what was typed when the delete is backed out of", async () => {
    const user = userEvent.setup();
    stored.current = { ...stored.current, meatBatches: [FINISHED] };
    open();
    await user.click(screen.getByRole("button", { name: "Edit Fall broilers" }));
    const form = within(screen.getByRole("dialog", { name: "Edit Fall broilers" }));
    await user.type(form.getByLabelText(/^Notes/), "Two were small");
    await user.click(form.getByRole("button", { name: "Delete" }));

    const ask = document.querySelector("dialog[data-tier]") as HTMLElement;
    await user.click(within(ask).getByRole("button", { name: "Cancel" }));

    await vi.waitFor(() =>
      expect(
        within(screen.getByRole("dialog", { name: "Edit Fall broilers" })).getByLabelText(/^Notes/),
      ).toHaveValue("Two were small"),
    );
    expect(writes.removed).toEqual([]);
  });

  it("asks before deleting a batch, and offers to undo it", async () => {
    const user = userEvent.setup();
    stored.current = { ...stored.current, meatBatches: [FINISHED] };
    open();
    await user.click(screen.getByRole("button", { name: "Edit Fall broilers" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));

    const ask = document.querySelector("dialog[data-tier]") as HTMLElement;
    expect(ask).toHaveAttribute("data-tier", "standard");
    expect(ask.textContent).toContain("Fall broilers");
    expect(writes.removed).toEqual([]);

    await user.click(within(ask).getByRole("button", { name: "Delete" }));
    await vi.waitFor(() => expect(writes.removed).toEqual([FINISHED.id]));
    expect(screen.queryByRole("dialog", { name: "Edit Fall broilers" })).toBeNull();

    await user.click(await screen.findByRole("button", { name: "Undo" }));
    await vi.waitFor(() => expect(writes.restored).toEqual([FINISHED.id]));
  });
});
