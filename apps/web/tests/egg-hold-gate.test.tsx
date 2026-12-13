import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";
import type { EggDisposition, EggHold, Flock } from "@galaxy-farm/module-poultry";

/**
 * Eggs leaving the place on a day they are held (POULTRY-R12, R28; X-R11).
 *
 * Sold or given away needs the one override, with a reason kept on the entry.
 * Kept is only warned about. Collecting is never stopped: the basket's form
 * says which eggs to keep apart.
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
const { DispositionsPanel } =
  await import("../app/(admin)/admin/chickens/eggs/_components/dispositions-panel.js");
const { EggHoldNote } =
  await import("../app/(admin)/admin/chickens/eggs/_components/egg-hold-note.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const HENS = "01ARZ3NDEKTSV4RRFFQ69G5F01" as Ulid;

function inDays(days: number): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 12);
}

const HOLD: EggHold = {
  flockId: HENS,
  flockName: "Hens",
  source: "medicine",
  product: "Wormer",
  clearsOn: inDays(10),
  notForLayers: false,
};

function view(
  holds: readonly EggHold[] = [HOLD],
  dispositions: readonly EggDisposition[] = [],
  asked: Date[] = [],
  more: { ended?: readonly EggHold[]; ready?: boolean } = {},
) {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <DispositionsPanel
          dispositions={dispositions}
          contacts={[]}
          loading={false}
          holdsOn={(day) => {
            asked.push(day);
            return holds;
          }}
          justEnded={() => more.ended ?? []}
          holdsReady={more.ready}
          propertyId={PROPERTY}
          actorId={ACTOR}
        />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

async function openLog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /Log where some went/ }));
  return screen.getByRole("dialog");
}

beforeEach(() => {
  stored.current = {};
  stored.writes = [];
});

describe("logging where eggs went on a held day", () => {
  it("only warns about eggs that were kept, and saves them", async () => {
    const user = userEvent.setup();
    view();
    const panel = await openLog(user);

    expect(within(panel).getByText("Eggs are held on this day")).toBeTruthy();
    expect(within(panel).getByText(/Hens: held until .+\. Wormer/)).toBeTruthy();
    expect(within(panel).getByText(/not to eat eggs laid during a hold/)).toBeTruthy();
    expect(within(panel).queryByLabelText(/Log them anyway/)).toBeNull();

    await user.click(within(panel).getByRole("button", { name: "Log it" }));
    expect(stored.writes).toHaveLength(1);
    expect(stored.writes[0]?.value).toMatchObject({ kind: "kept", quantity: 12 });
    expect(stored.writes[0]?.value["holdReason"]).toBeUndefined();
  });

  it("will not log eggs sold until the box is ticked and a reason is given", async () => {
    const user = userEvent.setup();
    view();
    const panel = await openLog(user);
    await user.selectOptions(within(panel).getByLabelText(/What happened/), "sold");

    expect(within(panel).getByText(/Do not sell them or give them away/)).toBeTruthy();
    await user.click(within(panel).getByRole("button", { name: "Log it" }));
    expect(within(panel).getByText(/Tick this to log them anyway/)).toBeTruthy();
    expect(stored.writes).toEqual([]);

    await user.click(within(panel).getByLabelText(/Log them anyway/));
    // Ticked: the complaint about the box goes with it.
    expect(within(panel).queryByText(/Tick this to log them anyway/)).toBeNull();
    await user.type(within(panel).getByLabelText(/Why these eggs can go/), "   ");
    await user.click(within(panel).getByRole("button", { name: "Log it" }));
    expect(stored.writes).toEqual([]);

    await user.type(
      within(panel).getByLabelText(/Why these eggs can go/),
      "From the pullets' pen, not the hens",
    );
    await user.click(within(panel).getByRole("button", { name: "Log it" }));
    expect(stored.writes).toHaveLength(1);
    expect(stored.writes[0]?.value).toMatchObject({
      kind: "sold",
      holdReason: "From the pullets' pen, not the hens",
    });
    // The next lot starts unticked: each one is its own decision.
    expect((within(panel).getByLabelText(/Log them anyway/) as HTMLInputElement).checked).toBe(
      false,
    );
  });

  it("holds eggs given away the same way", async () => {
    const user = userEvent.setup();
    view();
    const panel = await openLog(user);
    await user.selectOptions(within(panel).getByLabelText(/What happened/), "given");
    await user.click(within(panel).getByRole("button", { name: "Log it" }));

    expect(stored.writes).toEqual([]);
    expect(within(panel).getByLabelText(/Log them anyway/)).toBeTruthy();
  });

  it("asks about the day on the form, and says nothing on a clear day", async () => {
    const user = userEvent.setup();
    const asked: Date[] = [];
    view([], [], asked);
    const panel = await openLog(user);
    await user.selectOptions(within(panel).getByLabelText(/What happened/), "sold");

    expect(within(panel).queryByText("Eggs are held on this day")).toBeNull();
    await user.click(within(panel).getByRole("button", { name: "Log it" }));
    expect(stored.writes).toHaveLength(1);
    expect(stored.writes[0]?.value["holdReason"]).toBeUndefined();

    const today = new Date();
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((day) => day.getDate() === today.getDate() && day.getHours() === 12)).toBe(
      true,
    );
  });
});

describe("around a hold", () => {
  it("names a hold that has just ended, as a note and not a stop", async () => {
    const user = userEvent.setup();
    const ended = { ...HOLD, clearsOn: inDays(-1) };
    view([], [], [], { ended: [ended] });
    const panel = await openLog(user);
    await user.selectOptions(within(panel).getByLabelText(/What happened/), "sold");

    expect(within(panel).getByText("Some eggs may still be held")).toBeTruthy();
    expect(within(panel).getByText(/Hens: held until .+\. Wormer/)).toBeTruthy();
    expect(within(panel).getByText(/Sell or give away only the ones laid since/)).toBeTruthy();
    expect(within(panel).queryByLabelText(/Log them anyway/)).toBeNull();

    await user.click(within(panel).getByRole("button", { name: "Log it" }));
    expect(stored.writes).toHaveLength(1);
    expect(stored.writes[0]?.value["holdReason"]).toBeUndefined();
  });

  it("will not log eggs leaving before the medicine and feeds have been read", async () => {
    const user = userEvent.setup();
    view([], [], [], { ready: false });
    const panel = await openLog(user);
    await user.selectOptions(within(panel).getByLabelText(/What happened/), "given");
    await user.click(within(panel).getByRole("button", { name: "Log it" }));

    expect(stored.writes).toEqual([]);
    expect(within(panel).getByText(/Still reading the flocks' medicine/)).toBeTruthy();

    // Eggs kept are not held up by it.
    await user.selectOptions(within(panel).getByLabelText(/What happened/), "kept");
    await user.click(within(panel).getByRole("button", { name: "Log it" }));
    expect(stored.writes).toHaveLength(1);
  });
});

describe("an entry that went past a hold", () => {
  const SOLD = {
    id: "01ARZ3NDEKTSV4RRFFQ69G5D01" as Ulid,
    propertyId: PROPERTY,
    createdAt: new Date(),
    updatedAt: new Date(),
    disposedOn: inDays(0),
    quantity: 12,
    kind: "sold",
    holdReason: "Hatching eggs, not for eating",
  } as EggDisposition;

  it("says so on its row and opens with the reason filled in", async () => {
    const user = userEvent.setup();
    view([HOLD], [SOLD]);

    expect(screen.getByText(/Logged past a hold: Hatching eggs, not for eating/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /^Edit Sold 12/ }));
    const panel = screen.getByRole("dialog");
    expect((within(panel).getByLabelText(/Log them anyway/) as HTMLInputElement).checked).toBe(
      true,
    );
    expect(
      (within(panel).getByLabelText(/Why these eggs can go/) as HTMLTextAreaElement).value,
    ).toBe("Hatching eggs, not for eating");

    await user.click(within(panel).getByRole("button", { name: "Save changes" }));
    expect(stored.writes[0]).toMatchObject({
      kind: "update",
      id: SOLD.id,
      value: { holdReason: "Hatching eggs, not for eating" },
    });
  });

  it("drops the reason when the entry is changed to eggs kept", async () => {
    const user = userEvent.setup();
    view([HOLD], [SOLD]);

    await user.click(screen.getByRole("button", { name: /^Edit Sold 12/ }));
    const panel = screen.getByRole("dialog");
    await user.selectOptions(within(panel).getByLabelText(/What happened/), "kept");
    await user.click(within(panel).getByRole("button", { name: "Save changes" }));

    const patch = stored.writes[0]?.value as Record<string, unknown>;
    // The key is there and empty, which is what clears the column.
    expect("holdReason" in patch).toBe(true);
    expect(patch["holdReason"]).toBeUndefined();
  });

  it("will not save a held-day sale whose box was unticked", async () => {
    const user = userEvent.setup();
    view([HOLD], [SOLD]);

    await user.click(screen.getByRole("button", { name: /^Edit Sold 12/ }));
    const panel = screen.getByRole("dialog");
    await user.click(within(panel).getByLabelText(/Log them anyway/));
    await user.click(within(panel).getByRole("button", { name: "Save changes" }));
    expect(stored.writes).toEqual([]);
    expect(within(panel).getByText(/Tick this to log them anyway/)).toBeTruthy();
  });
});

describe("the note at the basket", () => {
  const today = () => {
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  };
  const flock = (over: Partial<Flock> = {}): Flock =>
    ({
      id: HENS,
      propertyId: PROPERTY,
      createdAt: new Date(),
      updatedAt: new Date(),
      name: "Hens",
      species: "chicken",
      openingCount: 12,
      active: true,
      ...over,
    }) as Flock;
  const wormer = {
    id: "01ARZ3NDEKTSV4RRFFQ69G5M01" as Ulid,
    givenOn: inDays(-2),
    product: "Wormer",
    eggWithdrawalDays: 14,
  };

  it("names the held flock and what to do with its eggs", () => {
    render(
      <EggHoldNote
        flocks={[flock({ medicines: [wormer] })]}
        flockId={HENS}
        day={today()}
        propertyId={PROPERTY}
      />,
    );
    expect(screen.getByText(/^Eggs from Hens are held until /)).toBeTruthy();
    expect(screen.getByText(/Wormer\. Count them as usual/)).toBeTruthy();
  });

  it("says nothing for a clear flock, or a basket from another one", () => {
    const pullets = flock({ id: "01ARZ3NDEKTSV4RRFFQ69G5F02" as Ulid, name: "Pullets" });
    const { container } = render(
      <EggHoldNote
        flocks={[flock({ medicines: [wormer] }), pullets]}
        flockId={pullets.id}
        day={today()}
        propertyId={PROPERTY}
      />,
    );
    expect(container.textContent).toBe("");
  });

  it("lists every held flock when the basket is the whole place's", () => {
    const feed = {
      id: "01ARZ3NDEKTSV4RRFFQ69G5T01",
      name: "Chick starter",
      medicated: true,
      notForLayers: true,
    };
    const pullets = flock({ id: "01ARZ3NDEKTSV4RRFFQ69G5F02" as Ulid, name: "Pullets" });
    stored.current = {
      feedTypes: [feed],
      feedingPlans: [
        {
          id: "01ARZ3NDEKTSV4RRFFQ69G5L01",
          active: true,
          flockIds: [pullets.id],
          lines: [{ feedTypeId: feed.id }],
          updatedAt: new Date(),
        },
      ],
    };
    render(
      <EggHoldNote
        flocks={[flock({ medicines: [wormer] }), pullets]}
        flockId=""
        day={today()}
        propertyId={PROPERTY}
      />,
    );
    expect(screen.getByText("Eggs from these flocks are held")).toBeTruthy();
    expect(screen.getByText(/Hens: held until/)).toBeTruthy();
    expect(screen.getByText(/Pullets: held while it is fed/)).toBeTruthy();
  });
});
