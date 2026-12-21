import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

/**
 * The Ask sheet (look K6): questions to tap, answers that link to the animal,
 * and a line that says what happened shown as an entry before it is saved.
 * Made-up animals and places only.
 */

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
  useStoresReady: () => true,
}));

const push = vi.fn();
const at = vi.hoisted(() => ({ path: "/admin/cattle" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => at.path,
}));

const late = vi.hoisted(() => ({
  chores: [] as Record<string, unknown>[],
  due: [] as Record<string, unknown>[],
}));

vi.mock("@/app/(admin)/admin/_components/chores-card", () => ({
  useChoreSheet: () => ({ sheet: late.chores }),
}));

vi.mock("@/lib/use-due-list", () => ({
  useDueList: () => ({
    items: late.due,
    hrefFor: () => "/admin/equipment/01ARZ3NDEKTSV4RRFFQ69G5E01",
  }),
}));

const { SearchPaletteProvider, useSearchPalette } =
  await import("../app/(admin)/_components/search-palette.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const DAISY = "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid;
const ROSE = "01ARZ3NDEKTSV4RRFFQ69G5A02" as Ulid;
const NORTH = "01ARZ3NDEKTSV4RRFFQ69G5Z01" as Ulid;
const FLOCK = "01ARZ3NDEKTSV4RRFFQ69G5F01" as Ulid;

const today = new Date();
const daysAgo = (days: number) =>
  new Date(today.getFullYear(), today.getMonth(), today.getDate() - days, 12);

const cow = (id: Ulid, name: string, tagNumber: string) => ({
  id,
  propertyId: PROPERTY,
  species: "cattle",
  sex: "female",
  status: "active",
  ownership: "own",
  dobIsEstimate: false,
  safetyLevel: 1,
  photoKeys: [],
  name,
  tagNumber,
  createdAt: today,
  updatedAt: today,
});

function Opener() {
  const ask = useSearchPalette();
  return (
    <button type="button" onClick={ask.open}>
      Open Ask
    </button>
  );
}

async function openAsk() {
  const user = userEvent.setup();
  render(
    <SearchPaletteProvider propertyId={PROPERTY} actorId={ACTOR}>
      <Opener />
    </SearchPaletteProvider>,
  );
  await user.click(screen.getByRole("button", { name: "Open Ask" }));
  return user;
}

beforeEach(() => {
  push.mockClear();
  at.path = "/admin/cattle";
  window.sessionStorage.clear();
  late.chores = [];
  late.due = [];
  stored.current = {
    animals: [cow(DAISY, "Daisy", "12"), cow(ROSE, "Rose", "40")],
    zones: [{ id: NORTH, name: "North pasture", type: "pasture", active: true, indoor: false }],
    zoneAssignments: [{ id: "a1", animalId: DAISY, zoneId: NORTH, periodFrom: daysAgo(30) }],
    healthRecords: [
      {
        id: "h1",
        animalId: ROSE,
        date: daysAgo(1),
        withdrawalDays: 10,
        product: "Penicillin",
      },
    ],
    flocks: [{ id: FLOCK, name: "Layers", species: "chicken", active: true }],
    eggLogs: [
      { id: "e1", flockId: FLOCK, collectedOn: daysAgo(0), total: 10, breakdown: [] },
      { id: "e2", flockId: FLOCK, collectedOn: daysAgo(2), total: 8, breakdown: [] },
    ],
  };
});

describe("Ask", () => {
  it("opens with a few questions to tap and one box", async () => {
    await openAsk();
    const dialog = screen.getByRole("dialog", { name: "Ask" });
    const questions = within(dialog).getByRole("region", { name: "Questions to tap" });
    expect(within(questions).getAllByRole("button")).toHaveLength(6);
    expect(
      within(dialog).getByRole("combobox", {
        name: "Ask a question, search, or say what happened",
      }),
    ).toBeInTheDocument();
  });

  it("answers a tapped question with a sentence and a link to the animal", async () => {
    const user = await openAsk();
    await user.click(screen.getByRole("button", { name: "Who's on withdrawal?" }));

    const answer = screen.getByRole("region", { name: "Answer" });
    expect(within(answer).getByText("1 animal is on withdrawal.")).toBeInTheDocument();
    expect(within(answer).getByRole("link", { name: /Rose.*Clears.*Penicillin/ })).toHaveAttribute(
      "href",
      `/admin/cattle/${ROSE}`,
    );
    expect(screen.getByRole("button", { name: "Who's on withdrawal?" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.queryByText(/Nothing on this device/)).not.toBeInTheDocument();

    // Tapping it again clears the box.
    await user.click(screen.getByRole("button", { name: "Who's on withdrawal?" }));
    expect(screen.queryByRole("region", { name: "Answer" })).not.toBeInTheDocument();
  });

  it("lists late chores and late reminders together", async () => {
    late.chores = [
      { id: "c1", title: "Fix the gate", carriedOver: true, overdue: true },
      { id: "c2", title: "Done already", carriedOver: true, overdue: true, completedAt: today },
    ];
    late.due = [
      { id: "d1", kind: "maintenance_due", title: "Oil change", late: true, daysLeft: -3 },
      { id: "d2", kind: "maintenance_due", title: "Grease", late: false, daysLeft: 4 },
    ];
    const user = await openAsk();
    await user.click(screen.getByRole("button", { name: "What's late?" }));

    const answer = screen.getByRole("region", { name: "Answer" });
    expect(within(answer).getByText("2 things are late.")).toBeInTheDocument();
    expect(within(answer).getByRole("link", { name: /Fix the gate/ })).toHaveAttribute(
      "href",
      "/admin",
    );
    expect(within(answer).getByRole("link", { name: /Oil change/ })).toBeInTheDocument();
    expect(within(answer).queryByRole("link", { name: /Grease|Done already/ })).toBeNull();
  });

  it("counts the week's eggs by flock", async () => {
    const user = await openAsk();
    await user.click(screen.getByRole("button", { name: "How many eggs this week?" }));
    const answer = screen.getByRole("region", { name: "Answer" });
    expect(within(answer).getByText("18 eggs in the last 7 days.")).toBeInTheDocument();
    expect(within(answer).getByRole("link", { name: /Layers.*18 eggs/ })).toBeInTheDocument();
  });

  it("gives eggs logged for no flock a row of their own, so the rows add up", async () => {
    stored.current["eggLogs"] = [
      ...(stored.current["eggLogs"] ?? []),
      { id: "e3", collectedOn: daysAgo(1), total: 6, breakdown: [] },
      // A flock since put in the Trash: its baskets still count.
      {
        id: "e4",
        flockId: "01ARZ3NDEKTSV4RRFFQ69G5F09",
        collectedOn: daysAgo(1),
        total: 4,
        breakdown: [],
      },
    ];
    const user = await openAsk();
    await user.click(screen.getByRole("button", { name: "How many eggs this week?" }));
    const answer = screen.getByRole("region", { name: "Answer" });
    expect(within(answer).getByText("28 eggs in the last 7 days.")).toBeInTheDocument();
    expect(within(answer).getByRole("link", { name: /Whole place.*10 eggs/ })).toHaveAttribute(
      "href",
      "/admin/chickens/eggs",
    );
  });

  it("leaves a cow that was sold off the withdrawal list", async () => {
    stored.current["animals"] = [
      cow(DAISY, "Daisy", "12"),
      { ...cow(ROSE, "Rose", "40"), status: "sold" },
    ];
    const user = await openAsk();
    await user.click(screen.getByRole("button", { name: "Who's on withdrawal?" }));
    expect(screen.getByText("Nobody is on withdrawal.")).toBeInTheDocument();
  });

  it("says why an animal is not on the place, not that she has no pen", async () => {
    stored.current["animals"] = [
      { ...cow(DAISY, "Daisy", "12"), status: "sold" },
      { ...cow(ROSE, "Rose", "40"), status: "expected" },
    ];
    const user = await openAsk();
    const box = screen.getByRole("combobox");
    await user.type(box, "Where is Daisy?");
    expect(screen.getByText("Daisy 12 was sold.")).toBeInTheDocument();
    await user.clear(box);
    await user.type(box, "where's Rose");
    expect(screen.getByText("Rose 40 is not here yet.")).toBeInTheDocument();
  });

  it("says where an animal is, with her and the place to open", async () => {
    const user = await openAsk();
    await user.type(screen.getByRole("combobox"), "Where is Daisy?");
    const answer = screen.getByRole("region", { name: "Answer" });
    expect(within(answer).getByText("Daisy 12 is in North pasture.")).toBeInTheDocument();
    expect(within(answer).getByRole("link", { name: /Daisy/ })).toHaveAttribute(
      "href",
      `/admin/cattle/${DAISY}`,
    );
    expect(within(answer).getByRole("link", { name: /North pasture.*The place/ })).toHaveAttribute(
      "href",
      `/admin/farm/${NORTH}`,
    );
  });

  it("shows what was said as an entry to check, and opens the Log with it filled in", async () => {
    const user = await openAsk();
    await user.type(screen.getByRole("combobox"), "Daisy weighed 1240");

    const entry = screen.getByRole("region", { name: "Entry to check" });
    // Said to a screen reader too, from a line that was there before the entry.
    expect(screen.getByText("Entry to check: Weight, Daisy 12, 1240 lb, Today.")).toHaveAttribute(
      "role",
      "status",
    );
    expect(within(entry).getByText("Weight")).toBeInTheDocument();
    expect(within(entry).getByText("Daisy 12")).toBeInTheDocument();
    expect(within(entry).getByText("1240 lb")).toBeInTheDocument();
    const open = within(entry).getByRole("link", { name: "Check and save" });
    expect(open).toHaveAttribute(
      "href",
      `/admin/log?kind=weight&animals=${DAISY}&from=%2Fadmin%2Fcattle&step=3`,
    );
    // Nothing is written until the Log's own Save.
    expect(window.sessionStorage.getItem("gf:log-draft:weight.values")).toBeNull();

    // jsdom cannot follow a link; the click is what is under test.
    const stay = (event: Event) => event.preventDefault();
    window.addEventListener("click", stay, true);
    await user.click(open);
    window.removeEventListener("click", stay, true);
    expect(window.sessionStorage.getItem("gf:log-draft:weight.values")).toBe(
      JSON.stringify({ [DAISY]: "1240" }),
    );
    expect(screen.queryByRole("dialog", { name: "Ask" })).not.toBeInTheDocument();
  });

  it("takes Enter to the entry when the line said what happened", async () => {
    const user = await openAsk();
    await user.type(screen.getByRole("combobox"), "moved Rose to the north pasture{Enter}");
    expect(push).toHaveBeenCalledWith(
      `/admin/log?kind=move&animals=${ROSE}&to=${NORTH}&from=%2Fadmin%2Fcattle&step=3`,
    );
  });

  it("opens her page for a name and a word about her, when the search finds her", async () => {
    stored.current["animals"] = [
      { ...cow(DAISY, "Daisy", "12"), breed: "Hereford" },
      cow(ROSE, "Rose", "40"),
    ];
    const user = await openAsk();
    await user.type(screen.getByRole("combobox"), "Daisy Hereford");
    expect(screen.queryByRole("region", { name: "Entry to check" })).not.toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(push).toHaveBeenCalledWith(`/admin/cattle/${DAISY}`);
  });

  it("opens somebody who has left on Enter, when she is the only one found", async () => {
    stored.current["animals"] = [
      { ...cow(DAISY, "Daisy", "12"), status: "sold" },
      cow(ROSE, "Rose", "40"),
    ];
    const user = await openAsk();
    await user.type(screen.getByRole("combobox"), "Daisy{Enter}");
    expect(push).toHaveBeenCalledWith(`/admin/cattle/${DAISY}`);
  });

  it("offers a note when a name comes with words the search does not find", async () => {
    const user = await openAsk();
    await user.type(screen.getByRole("combobox"), "Rose limping on the back left");
    const entry = screen.getByRole("region", { name: "Entry to check" });
    expect(within(entry).getByText("Note")).toBeInTheDocument();
    expect(within(entry).getByText("Rose 40")).toBeInTheDocument();
    expect(screen.queryByText(/Nothing on this device/)).not.toBeInTheDocument();
  });

  it("answers a question typed with a phone's curly apostrophe, chips still showing", async () => {
    const user = await openAsk();
    await user.type(screen.getByRole("combobox"), "Who’s on withdrawal?");
    expect(screen.getByText("1 animal is on withdrawal.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Who's on withdrawal?" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("does not offer an entry over the Log, which is one already under way", async () => {
    at.path = "/admin/log";
    const user = await openAsk();
    expect(screen.queryByText(/Or say what happened/)).not.toBeInTheDocument();
    await user.type(screen.getByRole("combobox"), "Daisy weighed 1240");
    expect(screen.queryByRole("region", { name: "Entry to check" })).not.toBeInTheDocument();
  });

  it("moves through the results with the arrow keys, and Enter opens the highlighted one", async () => {
    stored.current["animals"] = [
      cow(DAISY, "Daisy", "12"),
      cow("01ARZ3NDEKTSV4RRFFQ69G5A03" as Ulid, "Daisy Clover", "13"),
    ];
    const user = await openAsk();
    const box = screen.getByRole("combobox");
    await user.type(box, "Daisy");
    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(2);
    expect(box).toHaveAttribute("aria-activedescendant", options[0]?.id);

    await user.keyboard("{ArrowDown}");
    expect(box).toHaveAttribute("aria-activedescendant", options[1]?.id);
    expect(options[1]).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{Enter}");
    expect(push).toHaveBeenCalledWith(options[1]?.getAttribute("href"));
  });

  it("still finds an animal by name", async () => {
    const user = await openAsk();
    await user.type(screen.getByRole("combobox"), "Daisy");
    expect(screen.queryByRole("region", { name: "Entry to check" })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Daisy/ })).toHaveAttribute(
      "href",
      `/admin/cattle/${DAISY}`,
    );
  });
});
