import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import type * as BoardGroups from "../lib/board-groups.js";

/**
 * The breeding-group routes of the board API (spec §4.3, §5.2): who gets in,
 * and how a refusal reads. The store is tested against Postgres in
 * `board-groups.test.ts`.
 */

const state = vi.hoisted(() => ({
  token: undefined as Record<string, unknown> | undefined,
  calls: [] as { name: string; args: unknown[] }[],
  outcome: { ok: true, saved: true } as { ok: true; saved: boolean } | { ok: false; error: string },
}));

vi.mock("@/lib/board-store", () => ({
  authorizeBoardRequest: async () => state.token,
}));

vi.mock("@/lib/board-groups", async (importOriginal) => {
  const real = await importOriginal<typeof BoardGroups>();
  const record =
    (name: string) =>
    async (...args: unknown[]) => {
      state.calls.push({ name, args });
      return state.outcome;
    };
  return {
    ...real,
    boardGroups: async () => ({ today: "2026-11-30", groups: [], customers: [] }),
    createBoardGroup: record("create"),
    addBoardOwner: record("owner"),
    addBoardOurCows: record("cows"),
    logBoardBreeding: record("breeding"),
  };
});

const groups = await import("../app/api/board/v1/groups/route.js");
const owners = await import("../app/api/board/v1/groups/[id]/owners/route.js");
const cows = await import("../app/api/board/v1/groups/[id]/cows/route.js");
const breeding = await import("../app/api/board/v1/breeding/route.js");

const PERSON = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid,
  propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid,
  label: "Hive",
  createdAt: new Date(),
  createdBy: "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid,
  via: "hive",
  role: "owner",
};

const req = (body?: unknown) =>
  new Request("https://farm.example/api/board/v1/groups", {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: "Hive x", "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
const params = { params: Promise.resolve({ id: "01ARZ3NDEKTSV4RRFFQ69G5FG1" }) };

beforeEach(() => {
  state.token = PERSON;
  state.calls = [];
  state.outcome = { ok: true, saved: true };
});

describe("who gets in", () => {
  it("reads the groups for an owner signed in through Hive", async () => {
    const response = await groups.GET(req());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ groups: [] });
  });

  it("refuses a fridge token, the household screen and a housesitter", async () => {
    for (const token of [
      { ...PERSON, via: undefined, role: undefined },
      { ...PERSON, role: undefined },
      { ...PERSON, role: "housesitter" },
    ]) {
      state.token = token;
      const response = await groups.GET(req());
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ error: "forbidden" });
    }
  });

  it("is a 401 with no caller at all", async () => {
    state.token = undefined;
    expect((await groups.POST(req({ name: "X" }))).status).toBe(401);
  });
});

describe("writes", () => {
  it("passes a new group, an owner, our cows and a heat through", async () => {
    expect(
      (
        await groups.POST(
          req({ name: "Feb", startsOn: "2027-02-03", key: "k".repeat(20), at: 5, dryRun: true }),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await owners.POST(
          req({
            ownerName: "Butch",
            tags: ["B7"],
            head: 3,
            ownerPullsCidrs: true,
            notes: "n",
            breedingOn: "2026-12-12",
            site: "North lot",
          }),
          params,
        )
      ).status,
    ).toBe(200);
    expect((await cows.POST(req({ tags: ["Y12"] }), params)).status).toBe(200);
    expect(
      (
        await breeding.POST(
          req({ kind: "heat", tags: ["Y12"], standing: false, when: "2026-12-11T15:00:00Z" }),
        )
      ).status,
    ).toBe(200);
    expect(state.calls.map((call) => call.name)).toEqual(["create", "owner", "cows", "breeding"]);
    expect(state.calls[0]?.args[1]).toMatchObject({
      name: "Feb",
      startsOn: "2027-02-03",
      at: 5,
      dryRun: true,
    });
    expect(state.calls[1]?.args[2]).toMatchObject({
      ownerName: "Butch",
      tags: ["B7"],
      head: 3,
      ownerPullsCidrs: true,
      breedingOn: "2026-12-12",
      site: "North lot",
    });
    expect(state.calls[3]?.args[1]).toMatchObject({ kind: "heat", standing: false });
  });

  it("takes a blank from the chatbot as nothing sent", async () => {
    await owners.POST(
      req({
        ownerName: "Butch",
        head: 3,
        service: "full",
        breedingOn: "",
        site: " ",
        pickUpOn: "",
      }),
      params,
    );
    const sent = state.calls[0]?.args[2] as Record<string, unknown>;
    expect(sent).toMatchObject({ ownerName: "Butch", head: 3, service: "full" });
    expect(sent["breedingOn"]).toBeUndefined();
    expect(sent["site"]).toBeUndefined();
    expect(sent["pickUpOn"]).toBeUndefined();
  });

  it("answers a refusal as a 409 with the reason, and a bad body as a 400", async () => {
    state.outcome = { ok: false, error: "Give their cows' tags or how many head." };
    const refused = await owners.POST(req({ ownerName: "Butch" }), params);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({
      error: "refused",
      detail: "Give their cows' tags or how many head.",
    });
    expect((await owners.POST(req("not json"), params)).status).toBe(400);
    expect((await groups.POST(req("[1]"))).status).toBe(400);
    expect((await cows.POST(req({ tag: "Y12" }), params)).status).toBe(400);
    expect((await breeding.POST(req({ kind: "bred" }))).status).toBe(400);
  });
});
