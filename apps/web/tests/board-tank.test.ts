import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";
import type {
  ExternalAnimal,
  RegistryAnimal,
  RegistryGraph,
  SemenInventory,
} from "@galaxy-farm/module-cattle";

/**
 * The semen tank through the board API (Eli, 2026-12-02): listing it by bull,
 * finding who an unlinked bull could be in a breed we have, and linking his
 * straws to his record, bringing him across from the catalog when he is new.
 */

const state = vi.hoisted(() => ({
  token: undefined as Record<string, unknown> | undefined,
  tables: {} as Record<string, readonly unknown[]>,
  writes: [] as { entity: string; operation: string; recordId: string; after: object }[][],
}));

vi.mock("@/lib/board-store", () => ({ authorizeBoardRequest: async () => state.token }));
vi.mock("@/lib/credential-store", () => ({ database: () => ({}) }));
vi.mock("@/lib/registry", () => ({ registryGraph: () => undefined }));
vi.mock("@/lib/server-write", () => ({
  writeRecords: async (_db: unknown, _p: unknown, _d: unknown, writes: never[]) => {
    state.writes.push(writes);
    return { ok: true };
  },
}));
vi.mock("@galaxy-farm/infra-db", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  repositoryFor: (_db: unknown, table: string) => ({
    list: async () => state.tables[table] ?? [],
  }),
}));

const route = await import("../app/api/board/v1/tank/route.js");
const { boardTankMatches, judge, linkBoardTank, registrationsIn } =
  await import("../lib/board-tank.js");

const P = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const base = { propertyId: P, createdAt: new Date(0), updatedAt: new Date(0) };
const PERSON = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid,
  propertyId: P,
  label: "Hive",
  createdAt: new Date(),
  createdBy: "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid,
  via: "hive",
  role: "owner",
};
const straw = (id: string, over: Partial<SemenInventory>) =>
  ({
    ...base,
    id: id as Ulid,
    strawsOnHand: 5,
    tank: "Gold",
    canister: "1",
    ...over,
  }) as SemenInventory;

const S1 = "01ARZ3NDEKTSV4RRFFQ69G5S01";
const S2 = "01ARZ3NDEKTSV4RRFFQ69G5S02";
const S3 = "01ARZ3NDEKTSV4RRFFQ69G5S03";
const HAWK = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5E02" as Ulid,
  name: "Black Hawk",
  breed: ["Angus"],
} as ExternalAnimal;

const montego: RegistryAnimal = {
  name: "ZNT Montego Bay",
  association: "Maine-Anjou",
  regNumber: "MA400001",
  breed: ["Maine-Anjou"],
  sex: "male",
  sire: { association: "Maine-Anjou", regNumber: "MA300001" },
};
const montegoSire: RegistryAnimal = {
  name: "Old Sire",
  association: "Maine-Anjou",
  regNumber: "MA300001",
  breed: ["Maine-Anjou"],
};
const angusMontego: RegistryAnimal = {
  name: "Montego Bay",
  association: "Angus",
  regNumber: "AN1234567",
  breed: ["Angus"],
};

const graph: RegistryGraph = {
  search: async () => ({
    found: [montego, angusMontego],
    total: 2,
    unpapered: 0,
    excludedByFilters: 0,
  }),
  get: async (_a, reg) => (reg === montego.regNumber ? montego : undefined),
  pedigree: async () => [{ ...montegoSire, position: "sire", generation: 1 }],
};

const token = PERSON as never;

beforeEach(() => {
  state.token = PERSON;
  state.writes = [];
  state.tables = {
    externalAnimals: [HAWK],
    semenInventory: [
      straw(S1, { sireName: "Montego Bay", notes: "Maine", strawsOnHand: 20 }),
      straw(S2, { sireName: "montego  bay", notes: "Maine", strawsOnHand: 9 }),
      straw(S3, { sireName: "Black Hawk", notes: "Angus" }),
    ],
  };
});

describe("GET /api/board/v1/tank", () => {
  it("lists the tank by bull and refuses anyone but a Hive owner or member", async () => {
    const req = new Request("https://farm.example/api/board/v1/tank", {
      headers: { Authorization: "Hive x" },
    });
    const body = await (await route.GET(req)).json();
    expect(body.bulls[0]).toMatchObject({
      sire: "Montego Bay",
      straws: 29,
      breeds: ["Maine-Anjou"],
    });
    expect(body.bulls[0].lines).toHaveLength(2);
    expect(body).toMatchObject({ lines: 3, linked: 0, unlinked: 2 });
    state.token = { ...PERSON, via: undefined };
    expect((await route.GET(req)).status).toBe(403);
  });
});

describe("who an unlinked bull could be", () => {
  it("reads numbers off the sheet and judges names", () => {
    expect(registrationsIn("Montego Bay MA400001")).toEqual(["MA400001"]);
    expect(judge("Montego Bay MA400001", ["MA400001"], montego)?.confidence).toBe("certain");
    expect(judge("Montego Bay", [], montego)?.confidence).toBe("likely");
    expect(judge("Montego", [], { name: "Montego Bay" })?.confidence).toBe("possible");
    expect(judge("Montego Bay", [], { name: "Hawk" })).toBeUndefined();
  });

  it("only offers a bull of the straw's breed, and finds the one on file", async () => {
    const result = await boardTankMatches(token, {}, {} as never, graph);
    const mb = result.bulls.find((bull) => bull.sire === "Montego Bay");
    expect(mb?.matches.map((m) => [m.name, m.confidence])).toEqual([["ZNT Montego Bay", "likely"]]);
    expect(mb?.otherBreeds[0]).toContain("Montego Bay (Angus)");
    const hawk = result.bulls.find((bull) => bull.sire === "Black Hawk");
    expect(hawk?.matches[0]).toMatchObject({ source: "on_file", id: HAWK.id });
    expect(result.catalog).toBe("searched");
  });

  it("answers on time from the records on file when the catalog is slow", async () => {
    vi.useFakeTimers();
    try {
      const slow: RegistryGraph = { ...graph, search: () => new Promise(() => {}) };
      const pending = boardTankMatches(token, {}, {} as never, slow);
      await vi.advanceTimersByTimeAsync(6_000);
      const result = await pending;
      expect(result.catalog).toBe("partial");
      const hawk = result.bulls.find((bull) => bull.sire === "Black Hawk");
      expect(hawk).toMatchObject({ catalogSearched: false });
      expect(hawk?.matches[0]).toMatchObject({ source: "on_file" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks the catalog for the page alone", async () => {
    const asked: unknown[] = [];
    await boardTankMatches(token, { sire: "hawk" }, {} as never, {
      ...graph,
      search: async (query) => {
        asked.push(query);
        return graph.search(query);
      },
    });
    expect(asked).toEqual([{ text: "black hawk", limit: 10, pageOnly: true }]);
  });

  it("still answers from the records on file with no catalog", async () => {
    const result = await boardTankMatches(token, { sire: "hawk" }, {} as never, undefined);
    expect(result.catalog).toBe("not_connected");
    expect(result.bulls).toHaveLength(1);
  });
});

describe("linking a bull's straws", () => {
  it("shows the import and the lines first, and writes nothing on a dry run", async () => {
    const outcome = await linkBoardTank(
      token,
      { sire: "Montego Bay", association: "Maine-Anjou", regNumber: "MA400001", dryRun: true },
      new Date(1_000),
      {} as never,
      graph,
    );
    expect(outcome).toMatchObject({
      ok: true,
      saved: false,
      bull: { name: "ZNT Montego Bay" },
      created: ["Old Sire (sire)", "ZNT Montego Bay"],
    });
    if (outcome.ok) expect(outcome.lines.map((l) => l.id)).toEqual([S1, S2]);
    expect(state.writes).toEqual([]);
  });

  it("brings him across with his sire joined up and points both lines at him", async () => {
    const outcome = await linkBoardTank(
      token,
      {
        sire: "montego bay",
        association: "Maine-Anjou",
        regNumber: "MA400001",
        key: "link-montego",
      },
      new Date(1_000),
      {} as never,
      graph,
    );
    expect(outcome.ok && outcome.saved).toBe(true);
    const writes = state.writes[0] ?? [];
    const created = writes.filter((w) => w.operation === "create");
    expect(created.map((w) => (w.after as ExternalAnimal).name)).toEqual([
      "Old Sire",
      "ZNT Montego Bay",
    ]);
    const bull = created[1]?.after as ExternalAnimal;
    expect(bull.sire).toEqual({ kind: "external", id: created[0]?.recordId });
    const lines = writes.filter((w) => w.entity === "semenInventory");
    expect(lines.map((w) => (w.after as SemenInventory).sireExternalId)).toEqual([
      bull.id,
      bull.id,
    ]);
  });

  it("brings an ancestor with two sets of papers across once, joined by either number", async () => {
    // The catalog returns the sire once per registration, and the calf names
    // him by the number his row is not keyed by.
    const papers = [
      { association: "Shorthorn", regNumber: "X3000001" },
      { association: "Maine-Anjou", regNumber: "MA300001" },
    ];
    const twoPapers: RegistryGraph = {
      ...graph,
      get: async () => ({ ...montego, sire: { association: "Shorthorn", regNumber: "X3000001" } }),
      pedigree: async () => [
        { ...montegoSire, registrations: papers, position: "sire", generation: 1 },
        {
          ...montegoSire,
          association: "Shorthorn",
          regNumber: "X3000001",
          registrations: papers,
          position: "sire",
          generation: 1,
        },
      ],
    };
    const outcome = await linkBoardTank(
      token,
      {
        sire: "montego bay",
        association: "Maine-Anjou",
        regNumber: "MA400001",
        key: "link-papers",
      },
      new Date(1_000),
      {} as never,
      twoPapers,
    );
    expect(outcome.ok).toBe(true);
    const created = (state.writes[0] ?? []).filter(
      (w) => w.entity === "externalAnimals" && w.operation === "create",
    );
    expect(created.map((w) => (w.after as ExternalAnimal).name)).toEqual([
      "Old Sire",
      "ZNT Montego Bay",
    ]);
    expect((created[1]?.after as ExternalAnimal).sire).toEqual({
      kind: "external",
      id: created[0]?.recordId,
    });
  });

  it("makes one record for a slot the catalog fills twice, and the calf points at it", async () => {
    // One bull entered in two herdbooks, spelled a little differently and
    // never joined up, both named as the sire. The calf names the second.
    const doubled: RegistryGraph = {
      ...graph,
      get: async () => ({ ...montego, sire: { association: "Angus", regNumber: "777" } }),
      pedigree: async () => [
        { ...montegoSire, position: "sire", generation: 1 },
        {
          ...montegoSire,
          name: "OLD  SIRE",
          association: "Angus",
          regNumber: "777",
          position: "sire",
          generation: 1,
        },
      ],
    };
    const outcome = await linkBoardTank(
      token,
      { sire: "montego bay", association: "Maine-Anjou", regNumber: "MA400001", key: "link-slot" },
      new Date(1_000),
      {} as never,
      doubled,
    );
    expect(outcome.ok).toBe(true);
    const created = (state.writes[0] ?? []).filter(
      (w) => w.entity === "externalAnimals" && w.operation === "create",
    );
    expect(created.map((w) => (w.after as ExternalAnimal).name)).toEqual([
      "Old Sire",
      "ZNT Montego Bay",
    ]);
    expect((created[1]?.after as ExternalAnimal).sire).toEqual({
      kind: "external",
      id: created[0]?.recordId,
    });
  });

  it("links to a record on file, and refuses a vague or unknown ask", async () => {
    const outcome = await linkBoardTank(
      token,
      { sire: "Black Hawk", id: HAWK.id },
      new Date(),
      {} as never,
      graph,
    );
    expect(outcome).toMatchObject({ ok: true, saved: true, created: [] });
    expect(
      await linkBoardTank(token, { sire: "Black Hawk" }, new Date(), {} as never, graph),
    ).toMatchObject({ ok: false });
    expect(
      await linkBoardTank(token, { sire: "Nobody", id: HAWK.id }, new Date(), {} as never, graph),
    ).toMatchObject({ ok: false, error: expect.stringContaining("No straws called Nobody") });
  });
});
