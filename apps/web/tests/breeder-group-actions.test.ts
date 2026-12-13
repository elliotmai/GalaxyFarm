import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Actor, Ulid } from "@galaxy-farm/core";

/**
 * The breeder's link setting a group up (Eli, 2026-12-10). The writers are
 * covered in board-groups.test.ts; this is the door in front of them: who may
 * call, what is refused before the database is asked, what is handed on, and
 * the words a refusal comes back in.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const LINK = "01ARZ3NDEKTSV4RRFFQ69G5FK1";
const GROUP = "01ARZ3NDEKTSV4RRFFQ69G5FG1";
const OWNER = "01ARZ3NDEKTSV4RRFFQ69G5FC1";
const DROP = "01ARZ3NDEKTSV4RRFFQ69G5FD1";

const state = vi.hoisted(() => ({
  actor: undefined as unknown,
  linkLive: true,
  deviceLive: true,
  redirects: [] as string[],
  groups: [] as unknown[][],
  owners: [] as unknown[][],
  ownerResult: undefined as unknown,
}));

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/auth", () => ({
  currentActor: async () => state.actor,
  signIn: async () => undefined,
}));
vi.mock("@/lib/breeder-store", () => ({ breederLinkLive: async () => state.linkLive }));
vi.mock("@/lib/office-store", () => ({}));
vi.mock("@/lib/device-store", () => ({ isDeviceLive: async () => state.deviceLive }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    state.redirects.push(to);
    throw new Error(`redirect ${to}`);
  },
}));
vi.mock("@/lib/breeder-groups", () => ({
  EMPTY_BREEDER_GROUPS: { today: "", groups: [], customers: [] },
  breederGroups: async () => ({ today: "2026-12-11", groups: [], customers: [{ id: "c" }] }),
}));
vi.mock("@/app/(breeder)/breeder/groups/groups-screen", () => ({ GroupsScreen: () => null }));
vi.mock("@/lib/user-store", () => ({ findUser: async () => undefined }));
vi.mock("@/lib/board-groups", () => ({
  createBoardGroup: async (...args: unknown[]) => {
    state.groups.push(args);
    return { ok: true, saved: true, group: { id: GROUP, name: "x", startsOn: "x" } };
  },
  addBoardOwner: async (...args: unknown[]) => {
    state.owners.push(args);
    return state.ownerResult;
  },
}));

const { addGroupOwner, startGroup } = await import("../app/(breeder)/breeder/_actions.js");
const { default: GroupsPage } = await import("../app/(breeder)/breeder/groups/page.js");

const dad: Actor = { id: LINK as Ulid, role: "breeder", propertyId: PROPERTY, breederLinkId: LINK };
const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const added = {
  ok: true,
  saved: true,
  owner: { id: OWNER, name: "Nell Ortega", new: false },
  dropOff: { id: DROP, new: true, droppedOffOn: "2026-12-16", service: "Everything here" },
  headCount: 6,
};

beforeEach(() => {
  state.actor = dad;
  state.linkLive = true;
  state.deviceLive = true;
  state.redirects.length = 0;
  state.groups.length = 0;
  state.owners.length = 0;
  state.ownerResult = added;
});

describe("who may set a group up", () => {
  it("turns away a link that was revoked, a customer, and nobody at all", async () => {
    const group = { name: "January group", startsOn: day(7) };
    const owner = { groupId: GROUP, ownerId: OWNER, head: 4, service: "full" };
    const refused = { ok: false, error: "This link no longer works. Ask for a new one." };

    state.linkLive = false;
    expect(await startGroup(group)).toEqual(refused);
    expect(await addGroupOwner(owner)).toEqual(refused);

    state.linkLive = true;
    state.actor = { id: OWNER, role: "customer", propertyId: PROPERTY };
    expect(await startGroup(group)).toEqual(refused);
    expect(await addGroupOwner(owner)).toEqual(refused);

    state.actor = undefined;
    expect(await startGroup(group)).toEqual(refused);
    expect(await addGroupOwner(owner)).toEqual(refused);

    expect(state.groups).toHaveLength(0);
    expect(state.owners).toHaveLength(0);
  });

  it("stamps his writes with his link, and the office tablet's with the tablet", async () => {
    await startGroup({ name: "January group", startsOn: day(7), notes: "  " });
    expect(state.groups[0]?.[0]).toEqual({
      propertyId: PROPERTY,
      deviceId: `breeder:${LINK}`,
      from: "the breeder's link",
    });
    // A note of spaces is no note.
    expect(state.groups[0]?.[1]).toEqual({
      name: "January group",
      startsOn: day(7),
      notes: undefined,
    });

    state.actor = { id: LINK, role: "kiosk", propertyId: PROPERTY, deviceId: LINK };
    await startGroup({ name: "February group", startsOn: day(40) });
    const tablet = { propertyId: PROPERTY, deviceId: `kiosk:${LINK}`, from: "the office tablet" };
    expect(state.groups[1]?.[0]).toEqual(tablet);
    await addGroupOwner({ groupId: GROUP, ownerId: OWNER, head: 4, service: "full" });
    expect(state.owners[0]?.[0]).toEqual(tablet);

    // A tablet that was unpaired stops on its next tap.
    state.deviceLive = false;
    const refused = { ok: false, error: "This link no longer works. Ask for a new one." };
    expect(await startGroup({ name: "March group", startsOn: day(70) })).toEqual(refused);
    expect(
      await addGroupOwner({ groupId: GROUP, ownerId: OWNER, head: 4, service: "full" }),
    ).toEqual(refused);
    expect(state.groups).toHaveLength(2);
    expect(state.owners).toHaveLength(1);
  });

  it("shows the page, with its customers' names, to nobody else", async () => {
    // His live link reads the groups.
    const shown = (await GroupsPage()) as {
      props: { children: { props: { view?: unknown; here?: string } }[] };
    };
    const [groups, pages] = shown.props.children;
    expect(groups?.props.view).toMatchObject({ customers: [{ id: "c" }] });
    // With the way to his other two pages under it (audit G4).
    expect(pages?.props.here).toBe("/breeder/groups");
    expect(state.redirects).toEqual([]);

    state.linkLive = false;
    await expect(GroupsPage()).rejects.toThrow("redirect /breeder/link");
    state.linkLive = true;
    state.actor = { id: OWNER, role: "customer", propertyId: PROPERTY };
    await expect(GroupsPage()).rejects.toThrow("redirect /breeder/link");
    state.actor = undefined;
    await expect(GroupsPage()).rejects.toThrow("redirect /breeder/link");
    expect(state.redirects).toHaveLength(3);
  });
});

describe("starting a group", () => {
  it("wants a day, and one that is not a slip of the year", async () => {
    expect(await startGroup({ name: "January group", startsOn: "" })).toEqual({
      ok: false,
      error: "Pick the day the CIDRs go in.",
    });
    for (const startsOn of [day(-60), day(500)]) {
      expect(await startGroup({ name: "January group", startsOn })).toEqual({
        ok: false,
        error: "That day is too far off. Pick one within the next year.",
      });
    }
    expect(state.groups).toHaveLength(0);

    // Last week's group, written down late, is fine.
    expect(await startGroup({ name: "January group", startsOn: day(-7) })).toEqual({
      ok: true,
      id: GROUP,
    });

    // The form's ask goes with it: the writer starts one group per ask.
    const ask = { key: "a".repeat(36), at: 1_800_000_000_000 };
    await startGroup({ name: "January group", startsOn: day(7), ...ask });
    expect(state.groups.at(-1)?.[1]).toMatchObject(ask);
  });
});

describe("adding an owner", () => {
  it("hands on what the form says and nothing that does not go with the service", async () => {
    const result = await addGroupOwner({
      groupId: GROUP,
      ownerName: "Nell Ortega",
      phone: "940 555 0188",
      head: 6,
      service: "own_cidr",
      ownerPullsCidrs: true,
      droppedOffOn: "2026-12-16",
      // Left over in the form from another service.
      breedingOn: "2026-12-20",
      site: "North lot",
      notes: "Gate code is on the sheet",
    });
    expect(result).toEqual({ ok: true, id: DROP, owner: "Nell Ortega", head: 6, changed: false });
    expect(state.owners[0]?.[1]).toBe(GROUP);
    expect(state.owners[0]?.[2]).toEqual({
      ownerName: "Nell Ortega",
      phone: "940 555 0188",
      head: 6,
      service: "own_cidr",
      ownerPullsCidrs: true,
      droppedOffOn: "2026-12-16",
      notes: "Gate code is on the sheet",
      clearNotes: false,
    });

    await addGroupOwner({
      groupId: GROUP,
      ownerId: OWNER,
      ownerName: "ignored when an id is sent",
      head: 8,
      service: "on_site",
      droppedOffOn: "2026-12-16",
      breedingOn: "2026-12-20",
      site: "North lot",
    });
    expect(state.owners[1]?.[2]).toEqual({
      ownerId: OWNER,
      head: 8,
      service: "on_site",
      breedingOn: "2026-12-20",
      site: "North lot",
      notes: undefined,
      clearNotes: false,
    });
  });

  it("takes a note off only when the form was showing the one they had", async () => {
    const entry = { groupId: GROUP, ownerId: OWNER, head: 4, service: "full" };
    await addGroupOwner({ ...entry, notes: "" });
    await addGroupOwner({ ...entry, notes: "", changing: true });
    await addGroupOwner({ ...entry, notes: "Call first", changing: true });
    expect(state.owners.map((call) => (call[2] as { clearNotes: boolean }).clearNotes)).toEqual([
      false,
      true,
      false,
    ]);
  });

  it("refuses ids and head counts that could not have come from the form", async () => {
    const entry = { groupId: GROUP, ownerId: OWNER, head: 4, service: "full" };
    expect(await addGroupOwner({ ...entry, groupId: "nope" })).toMatchObject({
      ok: false,
      error: "That group is not open any more. Go back and pick it again.",
    });
    expect(await addGroupOwner({ ...entry, ownerId: "nope" })).toMatchObject({
      ok: false,
      error: "Pick the owner from the list again.",
    });
    for (const head of [0, 2.5, Number.NaN]) {
      expect(await addGroupOwner({ ...entry, head })).toMatchObject({
        ok: false,
        error: "Say how many head they are bringing.",
      });
    }
    expect(state.owners).toHaveLength(0);
  });

  it("says a refusal in his words, never with an id in it", async () => {
    const entry = { groupId: GROUP, ownerName: "Butch Walker", head: 4, service: "full" };
    const said = async (code: string | undefined) => {
      state.ownerResult = { ok: false, error: `raw (id ${OWNER})`, ...(code ? { code } : {}) };
      return addGroupOwner(entry);
    };
    expect(await said("no_group")).toEqual({
      ok: false,
      error: "That group is not open any more. Go back and pick it again.",
    });
    expect(await said("no_owner")).toEqual({
      ok: false,
      error: "Pick the owner from the list again.",
    });
    expect(await said("which_owner")).toEqual({
      ok: false,
      error: "More than one customer has that name. Pick the right one from the list.",
    });

    // Anything else is already in plain words.
    state.ownerResult = { ok: false, error: "December Group is closed." };
    expect(await addGroupOwner(entry)).toEqual({ ok: false, error: "December Group is closed." });

    // Somebody already in the group comes back as a change.
    state.ownerResult = { ...added, dropOff: { ...added.dropOff, new: false } };
    expect(await addGroupOwner(entry)).toMatchObject({ ok: true, changed: true });
  });
});
