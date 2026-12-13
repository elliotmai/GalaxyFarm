import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

/**
 * The page his blank breeding sheets print from (AI-R17, spec decision 96):
 * one sheet per owner and one for our own cows, or the one asked for by id.
 * Every name here is made up.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const GROUP = "01ARZ3NDEKTSV4RRFFQ69G5FG1" as Ulid;
const OWNER_A = "01ARZ3NDEKTSV4RRFFQ69G5FC1" as Ulid;
const OWNER_B = "01ARZ3NDEKTSV4RRFFQ69G5FC2" as Ulid;
const DROP_A = "01ARZ3NDEKTSV4RRFFQ69G5FD1" as Ulid;
const DROP_B = "01ARZ3NDEKTSV4RRFFQ69G5FD2" as Ulid;
const OUR_COW = "01ARZ3NDEKTSV4RRFFQ69G5FAH" as Ulid;

const base = {
  propertyId: PROPERTY,
  createdAt: new Date(2027, 1, 1),
  updatedAt: new Date(2027, 1, 1),
};

const asked = vi.hoisted(() => ({ search: "", group: undefined as string | undefined }));
const state = vi.hoisted(() => ({ api: {} as Record<string, unknown> }));

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(asked.search) }));
vi.mock("@/app/_components/sync-provider", () => ({
  useSyncStatus: () => ({ lastSyncedAt: undefined }),
}));
vi.mock("../app/(admin)/admin/cattle/group/_components/use-group", () => ({
  useGroup: (_property: string, _actor: string, chosen: string | undefined) => {
    asked.group = chosen;
    return state.api;
  },
}));

const { SheetScreen } =
  await import("../app/(admin)/admin/cattle/group/_components/sheet-screen.js");

function drop(id: Ulid, ownerId: Ulid) {
  return {
    ...base,
    id,
    groupId: GROUP,
    ownerId,
    droppedOffOn: new Date(2027, 1, 27, 12),
    animalIds: [],
  };
}

function api(more: Record<string, unknown> = {}) {
  return {
    loading: false,
    group: {
      ...base,
      id: GROUP,
      name: "Spring round",
      startsOn: new Date(2027, 2, 1, 12),
      animalIds: [OUR_COW],
    },
    drops: [drop(DROP_B, OWNER_B), drop(DROP_A, OWNER_A)],
    contacts: [
      { ...base, id: OWNER_A, name: "Abe Colter", phones: [] },
      { ...base, id: OWNER_B, name: "Tess Marlow", phones: [] },
    ],
    animals: [
      {
        ...base,
        id: OUR_COW,
        species: "cattle",
        sex: "female",
        status: "active",
        ownership: "own",
        name: "Juniper",
      },
    ],
    ...more,
  };
}

const sheetTitles = () =>
  screen.queryAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);

afterEach(() => {
  asked.search = "";
  asked.group = undefined;
  vi.restoreAllMocks();
});

describe("the breeding sheets page", () => {
  it("prints ours first, then each owner by name, a sheet each", () => {
    asked.search = `group=${GROUP}`;
    state.api = api();
    const { container } = render(<SheetScreen propertyId={PROPERTY} actorId={ACTOR} />);

    expect(asked.group).toBe(GROUP);
    expect(sheetTitles()).toEqual(["Our cows", "Abe Colter", "Tess Marlow"]);
    expect(container.querySelectorAll('article[data-print="sheet"]')).toHaveLength(3);
    expect(screen.getByText("Spring round, 3 sheets, a page each")).toBeInTheDocument();
  });

  it("prints the one owner asked for by their drop-off's id", () => {
    asked.search = `group=${GROUP}&owner=${DROP_B}`;
    state.api = api();
    render(<SheetScreen propertyId={PROPERTY} actorId={ACTOR} />);

    expect(sheetTitles()).toEqual(["Tess Marlow"]);
    expect(screen.getByRole("heading", { level: 1, name: "Breeding sheet" })).toBeInTheDocument();
  });

  it("prints only ours when asked for ours", () => {
    asked.search = `group=${GROUP}&owner=ours`;
    state.api = api();
    render(<SheetScreen propertyId={PROPERTY} actorId={ACTOR} />);

    expect(sheetTitles()).toEqual(["Our cows"]);
  });

  it("leaves ours off when none of ours is in the group", () => {
    asked.search = `group=${GROUP}`;
    const stub = api();
    state.api = { ...stub, group: { ...(stub.group as object), animalIds: [] } };
    render(<SheetScreen propertyId={PROPERTY} actorId={ACTOR} />);

    expect(sheetTitles()).toEqual(["Abe Colter", "Tess Marlow"]);
  });

  it("prints the running group when the address names no group", () => {
    asked.search = "";
    state.api = api();
    render(<SheetScreen propertyId={PROPERTY} actorId={ACTOR} />);

    expect(asked.group).toBeUndefined();
    expect(sheetTitles()).toHaveLength(3);
  });

  it.each([
    ["junk", "group=not-an-id"],
    ["a group that is not on this device", "group=01ARZ3NDEKTSV4RRFFQ69G5FZZ"],
  ])("prints no other group's sheets when the address names %s", (_what, search) => {
    asked.search = search;
    // The hook hands back the running group when the one asked for is not found.
    state.api = api();
    render(<SheetScreen propertyId={PROPERTY} actorId={ACTOR} />);

    expect(sheetTitles()).toEqual([]);
    expect(screen.getByText("That breeding group is not on this device")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Print" })).toBeNull();
  });

  it("opens the browser's print dialog from the Print button", async () => {
    asked.search = `group=${GROUP}`;
    state.api = api();
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    render(<SheetScreen propertyId={PROPERTY} actorId={ACTOR} />);

    await userEvent.click(screen.getByRole("button", { name: "Print" }));
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("says so, with no Print button, when the owner asked for is not in the group", () => {
    asked.search = `group=${GROUP}&owner=01ARZ3NDEKTSV4RRFFQ69G5FZZ`;
    state.api = api();
    render(<SheetScreen propertyId={PROPERTY} actorId={ACTOR} />);

    expect(screen.getByText("That owner is not in this group")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Print" })).toBeNull();
    expect(screen.getByRole("link", { name: "Back to the group" })).toHaveAttribute(
      "href",
      "/admin/cattle/group#group",
    );
  });

  it("waits for the records, and says when there is no group at all", () => {
    state.api = api({ loading: true });
    const { unmount } = render(<SheetScreen propertyId={PROPERTY} actorId={ACTOR} />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    unmount();

    state.api = api({ group: undefined, drops: [] });
    render(<SheetScreen propertyId={PROPERTY} actorId={ACTOR} />);
    expect(screen.getByText("No breeding group to print for")).toBeInTheDocument();
  });
});
