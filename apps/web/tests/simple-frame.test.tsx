import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

/**
 * The Simple view around the breeding board (design requirements 2026-12-10,
 * build step 1b). What is asserted is what he does: count a feed, tick the
 * house list on a day somebody is away, and answer a tank notice with a
 * reading, each confirmed at the bottom edge.
 */

const HAY = "01ARZ3NDEKTSV4RRFFQ69G5FF1" as Ulid;
const COW = "01ARZ3NDEKTSV4RRFFQ69G5FC1" as Ulid;

const calls = vi.hoisted(() => ({
  counted: [] as { feedTypeId: string; quantity: number }[],
  read: [] as { tank: string; inches: number; frost: boolean }[],
  ticked: [] as { id: string; done: boolean }[],
  refuse: undefined as string | undefined,
  /** The row a write made, as the server names it: what Undo is given. */
  made: undefined as string | undefined,
  undone: [] as { what: string; id: string }[],
  /** When set, a count waits on it: the write is on its way and not yet back. */
  gate: undefined as Promise<void> | undefined,
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("@/app/(admin)/admin/settings/_components/view-actions", () => ({
  openFullApp: async () => undefined,
}));
vi.mock("@/app/(breeder)/breeder/_actions", () => {
  const answer = () =>
    calls.refuse === undefined
      ? { ok: true, ...(calls.made === undefined ? {} : { id: calls.made }) }
      : { ok: false, error: calls.refuse };
  return {
    undoFeedCount: async ({ id }: { id: string }) => {
      calls.undone.push({ what: "count", id });
      await calls.gate;
      return answer();
    },
    undoTankReading: async ({ id }: { id: string }) => {
      calls.undone.push({ what: "reading", id });
      return answer();
    },
    countFeed: async (input: { feedTypeId: string; quantity: number }) => {
      calls.counted.push(input);
      await calls.gate;
      return answer();
    },
    logTankReading: async (input: { tank: string; inches: number; frost: boolean }) => {
      calls.read.push(input);
      return answer();
    },
    tickHouseChore: async (input: { id: string; done: boolean }) => {
      calls.ticked.push(input);
      return answer();
    },
  };
});

const { ToastProvider } = await import("@galaxy-farm/ui");
const { SimpleFrame } = await import("../app/(breeder)/breeder/_components/simple-frame.js");

type Props = Parameters<typeof SimpleFrame>[0];

const hay = {
  feedTypeId: HAY,
  name: "Round bales",
  unit: "round_bale",
  onHand: 12,
  overUsed: false,
  daysLeft: 5,
  low: true,
  countedOn: new Date("2026-12-03T18:00:00Z"),
} as const;

const quiet: Props["view"] = { feed: [hay], due: [], holds: [], tanks: [] };

const tank = { key: "", name: "Semen tank", contents: "12 straws from 1 sire, in canister 2" };

const page = (view: Props["view"] = quiet, over: Partial<Props> = {}) =>
  render(
    <ToastProvider>
      <SimpleFrame view={view} straws={[]} full={false} unavailable={false} {...over}>
        <h1>Breeding group</h1>
      </SimpleFrame>
    </ToastProvider>,
  );

beforeEach(() => {
  calls.counted.length = 0;
  calls.read.length = 0;
  calls.ticked.length = 0;
  calls.refuse = undefined;
  calls.made = undefined;
  calls.gate = undefined;
  calls.undone = [];
  // jsdom has no dialog methods; the sheet only needs them to exist.
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

describe("feed on hand", () => {
  it("says what is on the shelf, how long it lasts and that it is low", async () => {
    page();
    const shelf = (await screen.findByRole("heading", { name: "Feed on hand" })).closest(
      "section",
    ) as HTMLElement;

    expect(within(shelf).getByText("Round bales")).toBeTruthy();
    expect(within(shelf).getByText("12 round bales on hand · About 5 days left")).toBeTruthy();
    expect(within(shelf).getByText("Low")).toBeTruthy();
    expect(within(shelf).getByText(/^Counted /)).toBeTruthy();
  });

  it("counts a feed in a sheet, and says so with the number", async () => {
    page();
    await userEvent.click(await screen.findByRole("button", { name: "Count Round bales" }));

    const sheet = screen.getByRole("dialog", { name: "Count Round bales" });
    expect(within(sheet).getByText(/The app says 12 round bales/)).toBeTruthy();
    await userEvent.type(within(sheet).getByLabelText(/How many are there now/), "9");
    await userEvent.click(within(sheet).getByRole("button", { name: "Save count" }));

    expect(calls.counted).toEqual([{ feedTypeId: HAY, quantity: 9 }]);
    expect(await screen.findByText("Round bales counted: 9 round bales")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks for a number before it saves anything", async () => {
    page();
    await userEvent.click(await screen.findByRole("button", { name: "Count Round bales" }));
    await userEvent.click(screen.getByRole("button", { name: "Save count" }));

    expect(screen.getByText("Enter how many are there now, zero or more, like 12.")).toBeTruthy();
    expect(calls.counted).toEqual([]);
  });

  it("keeps the sheet open and says why when the farm refuses", async () => {
    calls.refuse = "That feed is not on the shelf any more.";
    page();
    await userEvent.click(await screen.findByRole("button", { name: "Count Round bales" }));
    await userEvent.type(screen.getByLabelText(/How many are there now/), "9");
    await userEvent.click(screen.getByRole("button", { name: "Save count" }));

    expect(await screen.findByText("That feed is not on the shelf any more.")).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Count Round bales" })).toBeTruthy();
  });

  it("holds Save only while the count is on its way, and gives it back after a refusal", async () => {
    let land = () => {};
    calls.gate = new Promise<void>((resolve) => (land = resolve));
    calls.refuse = "That feed is not on the shelf any more.";
    page();
    await userEvent.click(await screen.findByRole("button", { name: "Count Round bales" }));
    await userEvent.type(screen.getByLabelText(/How many are there now/), "9");
    await userEvent.click(screen.getByRole("button", { name: "Save count" }));

    // On its way: Save is busy, and a second tap writes nothing.
    const save = () => screen.getByRole("button", { name: "Save count" });
    await vi.waitFor(() => expect(save().getAttribute("aria-busy")).toBe("true"));
    await userEvent.click(save());
    expect(calls.counted).toHaveLength(1);

    // Back, and refused: the sheet is his again, whatever the page behind it is doing.
    land();
    calls.gate = undefined;
    await screen.findByText("That feed is not on the shelf any more.");
    await vi.waitFor(() => expect(save().getAttribute("aria-busy")).toBe("false"));
    calls.refuse = undefined;
    await userEvent.click(save());
    await vi.waitFor(() => expect(calls.counted).toHaveLength(2));
  });

  it("says where a feed comes from when none is on file", async () => {
    page({ ...quiet, feed: [] });
    expect(await screen.findByText(/No feed is on file yet/)).toBeTruthy();
  });
});

describe("the house list", () => {
  const sitting: Props["view"] = {
    ...quiet,
    sitter: {
      away: "The family",
      backOn: new Date("2026-12-13T18:00:00Z"),
      chores: [
        {
          id: "occurrence:x",
          title: "Shut the coop",
          detail: null,
          slot: "evening",
          done: false,
          eggs: false,
        },
        {
          id: "task:y",
          title: "Feed the dogs",
          detail: "1 scoop each",
          slot: "morning",
          done: true,
          eggs: false,
        },
      ],
    },
  };

  it("is not on the page when nobody is away", async () => {
    page();
    await screen.findByRole("heading", { name: "Feed on hand" });
    expect(screen.queryByRole("heading", { name: "House list" })).toBeNull();
  });

  it("shows who is away and how much is done", async () => {
    page(sitting);
    expect(await screen.findByRole("heading", { name: "House list" })).toBeTruthy();
    expect(screen.getByText(/The family away, back .* 1 of 2 done\./)).toBeTruthy();
    expect(
      (screen.getByRole("checkbox", { name: /Feed the dogs/ }) as HTMLInputElement).checked,
    ).toBe(true);
  });

  it("ticks a job, and Undo un-ticks it", async () => {
    page(sitting);
    await userEvent.click(await screen.findByRole("checkbox", { name: /Shut the coop/ }));

    expect(calls.ticked).toEqual([{ id: "occurrence:x", done: true }]);
    expect(await screen.findByText("Shut the coop: done")).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(calls.ticked.at(-1)).toEqual({ id: "occurrence:x", done: false });
  });
});

describe("what needs him", () => {
  it("says a row is urgent in a word, not only with a red edge", async () => {
    const row = { id: "a", title: "Semen tank is low: 6.5 in", line: "", tank: true };
    page({
      ...quiet,
      tanks: [tank],
      due: [
        { ...row, urgent: true },
        { ...row, id: "b", title: "Semen tank — read the nitrogen level", urgent: false },
      ],
    });
    const rows = within(await screen.findByRole("region", { name: "Needs you" })).getAllByRole(
      "listitem",
    );
    expect(within(rows[0]!).getByText("Now")).toBeTruthy();
    expect(within(rows[1]!).queryByText("Now")).toBeNull();
  });

  it("answers a tank notice with a reading", async () => {
    page({
      ...quiet,
      tanks: [tank],
      due: [
        {
          id: "tank_check:semenTank:",
          title: "Semen tank — read the nitrogen level",
          line: "No reading on record",
          urgent: false,
          tank: true,
        },
      ],
    });
    await userEvent.click(await screen.findByRole("button", { name: "Add reading" }));

    const sheet = screen.getByRole("dialog", { name: "Semen tank" });
    expect(within(sheet).getByText("No reading on record")).toBeTruthy();
    await userEvent.type(within(sheet).getByLabelText(/Depth today/), "6.5");
    await userEvent.click(within(sheet).getByRole("button", { name: "Save reading" }));

    expect(calls.read).toEqual([{ tank: "", inches: 6.5, frost: false }]);
    expect(await screen.findByText("Semen tank: 6.5 in saved")).toBeTruthy();
  });

  it("will not save a reading with no depth", async () => {
    page({ ...quiet, tanks: [tank] });
    await userEvent.click(await screen.findByRole("button", { name: "Tank" }));
    await userEvent.click(screen.getByRole("button", { name: "Save reading" }));

    expect(screen.getByText("Enter the depth in inches, from 0 to 60, like 6.5.")).toBeTruthy();
    expect(calls.read).toEqual([]);
  });

  it("says there is nothing to read when no tank holds straws", async () => {
    page();
    await userEvent.click(await screen.findByRole("button", { name: "Tank" }));
    expect(screen.getByText(/No straws are in a tank/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save reading" })).toBeNull();
  });

  it("names the animals that cannot be sold or hauled, and until when", async () => {
    page({
      ...quiet,
      holds: [
        {
          animalId: COW,
          label: "Juniper 14",
          clearsOn: new Date("2026-12-29T18:00:00Z"),
          product: "Example drug",
        },
      ],
    });

    expect(await screen.findByText("Do not sell or haul")).toBeTruthy();
    expect(screen.getByText("Juniper 14")).toBeTruthy();
    expect(screen.getByText(/until .*Dec 29.* · Example drug/)).toBeTruthy();
  });

  it("puts nothing above the breeding when nothing needs him", async () => {
    page();
    await screen.findByRole("heading", { name: "Feed on hand" });
    expect(screen.queryByRole("region", { name: "Needs you" })).toBeNull();
  });
});

describe("the row at the foot", () => {
  it("goes to the groups and the office, and offers the full app only to a signed-in person", async () => {
    page();
    const nav = await screen.findByRole("navigation", { name: "More" });

    expect(within(nav).getByRole("link", { name: "Groups" }).getAttribute("href")).toBe(
      "/breeder/groups",
    );
    expect(within(nav).getByRole("link", { name: "Office" }).getAttribute("href")).toBe(
      "/breeder/office",
    );
    expect(within(nav).queryByRole("button", { name: "Full app" })).toBeNull();
  });

  it("offers the full app to an owner or a member", async () => {
    page(quiet, { full: true });
    const nav = await screen.findByRole("navigation", { name: "More" });
    expect(within(nav).getByRole("button", { name: "Full app" })).toBeTruthy();
  });

  it("keeps the breeding board up when the feed could not be read", async () => {
    page(quiet, { unavailable: true });
    expect(await screen.findByRole("heading", { name: "Breeding group" })).toBeTruthy();
    expect(screen.getByText("Could not load the feed and the house list")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Feed on hand" })).toBeNull();
  });

  it("keeps the shelf, and the sheet open over it, when a later read fails", async () => {
    // Each write reads the page again; on a slow line one of those runs out of time.
    const { rerender } = page();
    await userEvent.click(await screen.findByRole("button", { name: "Count Round bales" }));
    await userEvent.type(screen.getByLabelText(/How many are there now/), "9");

    rerender(
      <ToastProvider>
        <SimpleFrame
          view={{ feed: [], due: [], holds: [], tanks: [] }}
          straws={[]}
          full={false}
          unavailable
        >
          <h1>Breeding group</h1>
        </SimpleFrame>
      </ToastProvider>,
    );

    expect(screen.getByText("Could not read the feed and the house list again")).toBeTruthy();
    expect(screen.queryByText("Could not load the feed and the house list")).toBeNull();
    expect(screen.getByRole("dialog", { name: "Count Round bales" })).toBeTruthy();
    expect(screen.getByLabelText(/How many are there now/)).toHaveProperty("value", "9");
    expect(screen.getByRole("button", { name: "Tank" })).toHaveProperty("disabled", false);
  });
});

describe("taking a count or a reading back (AI-R30)", () => {
  beforeEach(() => {
    calls.made = "01ARZ3NDEKTSV4RRFFQ69G5FN1";
    calls.undone = [];
  });

  it("offers Undo on a count, by the row the farm wrote", async () => {
    page();
    await userEvent.click(await screen.findByRole("button", { name: "Count Round bales" }));
    const sheet = screen.getByRole("dialog", { name: "Count Round bales" });
    await userEvent.type(within(sheet).getByLabelText(/How many are there now/), "9");
    await userEvent.click(within(sheet).getByRole("button", { name: "Save count" }));
    await screen.findByText("Round bales counted: 9 round bales");

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));

    expect(calls.undone).toEqual([{ what: "count", id: "01ARZ3NDEKTSV4RRFFQ69G5FN1" }]);
    // It says so, and what was taken back has no Undo of its own.
    expect(await screen.findByText("Taken back")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("offers Undo on a tank reading", async () => {
    page({ ...quiet, tanks: [tank] });
    await userEvent.click(await screen.findByRole("button", { name: "Tank" }));
    const sheet = screen.getByRole("dialog", { name: "Semen tank" });
    await userEvent.type(within(sheet).getByLabelText(/Depth today/), "6.5");
    await userEvent.click(within(sheet).getByRole("button", { name: "Save reading" }));
    await screen.findByText("Semen tank: 6.5 in saved");

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));

    expect(calls.undone).toEqual([{ what: "reading", id: "01ARZ3NDEKTSV4RRFFQ69G5FN1" }]);
  });

  it("leaves a sheet opened since Undo was tapped open, with what he typed", async () => {
    // Seen in the browser (2026-12-12): the Undo coming back closed the tank sheet.
    page({ ...quiet, tanks: [tank] });
    await userEvent.click(await screen.findByRole("button", { name: "Count Round bales" }));
    const count = screen.getByRole("dialog", { name: "Count Round bales" });
    await userEvent.type(within(count).getByLabelText(/How many are there now/), "9");
    await userEvent.click(within(count).getByRole("button", { name: "Save count" }));
    await screen.findByText("Round bales counted: 9 round bales");

    let land = () => {};
    calls.gate = new Promise<void>((resolve) => (land = resolve));
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    await userEvent.click(screen.getByRole("button", { name: "Tank" }));
    const sheet = screen.getByRole("dialog", { name: "Semen tank" });
    await userEvent.type(within(sheet).getByLabelText(/Depth today/), "6.5");

    land();
    expect(await screen.findByText("Taken back")).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Semen tank" })).toBeTruthy();
    expect(screen.getByLabelText(/Depth today/)).toHaveProperty("value", "6.5");
    // And the sheet is his to save.
    await vi.waitFor(() =>
      expect(screen.getByRole("button", { name: "Save reading" }).getAttribute("aria-busy")).toBe(
        "false",
      ),
    );
  });

  it("offers no Undo when the farm did not say which row it wrote", async () => {
    calls.made = undefined;
    page();
    await userEvent.click(await screen.findByRole("button", { name: "Count Round bales" }));
    const sheet = screen.getByRole("dialog", { name: "Count Round bales" });
    await userEvent.type(within(sheet).getByLabelText(/How many are there now/), "9");
    await userEvent.click(within(sheet).getByRole("button", { name: "Save count" }));

    await screen.findByText("Round bales counted: 9 round bales");
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("says why when the take-back is refused", async () => {
    page();
    await userEvent.click(await screen.findByRole("button", { name: "Count Round bales" }));
    const sheet = screen.getByRole("dialog", { name: "Count Round bales" });
    await userEvent.type(within(sheet).getByLabelText(/How many are there now/), "9");
    await userEvent.click(within(sheet).getByRole("button", { name: "Save count" }));
    await screen.findByText("Round bales counted: 9 round bales");

    calls.refuse = "That count can only be changed on the Feed screen now.";
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));

    expect(
      await screen.findByText("That count can only be changed on the Feed screen now."),
    ).toBeTruthy();
  });
});
