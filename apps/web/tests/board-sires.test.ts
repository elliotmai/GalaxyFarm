import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";
import type { ExternalAnimal, SemenInventory } from "@galaxy-farm/module-cattle";

/**
 * Which bulls for a cow, through the board API (Eli, 2026-12-02): the route's
 * door, and the same screening the breeding desk does, off server records.
 */

const state = vi.hoisted(() => ({
  token: undefined as Record<string, unknown> | undefined,
  tables: {} as Record<string, readonly unknown[]>,
}));

vi.mock("@/lib/board-store", () => ({
  authorizeBoardRequest: async () => state.token,
}));

vi.mock("@/lib/credential-store", () => ({ database: () => ({}) }));

vi.mock("@galaxy-farm/infra-db", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  repositoryFor: (_db: unknown, table: string) => ({
    list: async () => state.tables[table] ?? [],
  }),
}));

const route = await import("../app/api/board/v1/sires/route.js");
const { findCow } = await import("../lib/board-sires.js");
const { namesFor } = await import("../lib/cattle-names.js");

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
const OWNER = "01ARZ3NDEKTSV4RRFFQ69G5C01" as Ulid;

const cow = (id: string, over: Partial<Animal>): Animal =>
  ({
    ...base,
    id: id as Ulid,
    species: "cattle",
    sex: "female",
    dobIsEstimate: true,
    status: "active",
    ownership: "own",
    safetyLevel: 1,
    photoKeys: [],
    ...over,
  }) as Animal;

const WALLER_52 = cow("01ARZ3NDEKTSV4RRFFQ69G5A01", {
  tagNumber: "52",
  ownership: "client",
  ownerId: OWNER,
  status: "boarding",
});
const free = [
  { defect: "TH", status: "free" },
  { defect: "PHA", status: "free" },
  { defect: "DS", status: "free" },
];
const HAWK = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5E02" as Ulid,
  name: "Black Hawk 112P",
  geneticTests: [{ defect: "PHA", status: "carrier" }],
} as ExternalAnimal;
const MONTEGO = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5E01" as Ulid,
  name: "ZNT Montego Bay",
  breedComposition: [{ breed: "MA", percent: 100 }],
  geneticTests: free,
} as ExternalAnimal;
const straw = (id: string, over: Partial<SemenInventory>) =>
  ({
    ...base,
    id: id as Ulid,
    strawsOnHand: 5,
    tank: "Gold",
    canister: "1",
    ...over,
  }) as SemenInventory;

const req = (query: string) =>
  new Request(`https://farm.example/api/board/v1/sires?${query}`, {
    headers: { Authorization: "Hive x" },
  });

beforeEach(() => {
  state.token = PERSON;
  state.tables = {
    animals: [WALLER_52],
    contacts: [
      { ...base, id: OWNER, name: "Edwin Waller", lastName: "Waller", tags: ["customer"] },
    ],
    externalAnimals: [MONTEGO, HAWK],
    semenInventory: [
      straw("01ARZ3NDEKTSV4RRFFQ69G5S01", {
        sireName: "ZNT Montego Bay",
        sireExternalId: MONTEGO.id,
      }),
      straw("01ARZ3NDEKTSV4RRFFQ69G5S02", { sireName: "Black Hawk 112P", sireExternalId: HAWK.id }),
      straw("01ARZ3NDEKTSV4RRFFQ69G5S03", {
        sireName: "Waller Clean Up",
        ownerContactId: OWNER,
        notes: "Shorthorn",
        strawsOnHand: 2,
      }),
      straw("01ARZ3NDEKTSV4RRFFQ69G5S04", {
        sireName: "Somebody's Bull",
        ownerContactId: "01ARZ3NDEKTSV4RRFFQ69G5C02" as Ulid,
      }),
    ],
  };
});

describe("GET /api/board/v1/sires", () => {
  it("screens the bulls for a customer's cow named the farm's way", async () => {
    const response = await route.GET(req("cow=waller%2052"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.cow).toMatchObject({ name: "Waller 52", owner: "Edwin Waller" });
    // Their own straws first, then ours; another customer's never.
    expect(body.sires.map((s: { name: string }) => s.name)).toEqual([
      "Waller Clean Up",
      "ZNT Montego Bay",
    ]);
    expect(body.sires[1]).toMatchObject({
      standing: "pick",
      straws: 5,
      where: ["Gold tank, canister 1"],
    });
    expect(body.blocked).toEqual([
      expect.objectContaining({ name: "Black Hawk 112P", problems: ["Carries PHA"] }),
    ]);
    expect(body.pedigreeGaps[0]).toContain("No sire or dam on file for Waller 52");
  });

  it("filters by breed", async () => {
    const body = await (await route.GET(req("cow=52&breed=Shorthorn"))).json();
    expect(body.sires.map((s: { name: string }) => s.name)).toEqual(["Waller Clean Up"]);
  });

  it("says when no cow matches, and asks when several do", async () => {
    expect((await route.GET(req("cow=nobody"))).status).toBe(404);
    state.tables = {
      ...state.tables,
      animals: [WALLER_52, cow("01ARZ3NDEKTSV4RRFFQ69G5A02", { name: "Waller 52 heifer" })],
    };
    const response = await route.GET(req("cow=waller"));
    expect(response.status).toBe(409);
    expect((await response.json()).matches).toHaveLength(2);
  });

  it("needs a cow, and refuses anyone but a Hive owner or member", async () => {
    expect((await route.GET(req(""))).status).toBe(400);
    state.token = { ...PERSON, via: undefined, role: undefined };
    expect((await route.GET(req("cow=52"))).status).toBe(403);
  });
});

describe("findCow", () => {
  it("takes an exact label over a partial one", () => {
    const names = (a: Animal) => [a.name ?? a.tagNumber ?? ""];
    const a = cow("01ARZ3NDEKTSV4RRFFQ69G5A03", { name: "Andromeda" });
    const b = cow("01ARZ3NDEKTSV4RRFFQ69G5A04", { name: "Andromeda II" });
    expect(findCow([a, b], names, "andromeda")).toEqual({ cow: a });
  });
});

describe("findCow by any name she goes by (Eli, 2026-12-03)", () => {
  it("finds a customer's cow by what we call her and by owner and tag", () => {
    const philly = cow("01ARZ3NDEKTSV4RRFFQ69G5A05", {
      ownership: "client",
      ownerId: "01ARZ3NDEKTSV4RRFFQ69G5A99" as Ulid,
      name: "Paisley",
      callName: "Philly",
      tagNumber: "75",
      tagColor: "green",
      nameParts: ["callName"],
    });
    const names = namesFor([
      { id: "01ARZ3NDEKTSV4RRFFQ69G5A99" as Ulid, name: "Edwin Waller", lastName: "Waller" },
    ]);
    expect(names(philly)[0]).toBe("Waller Philly");
    for (const said of ["philly", "paisley", "green 75", "waller paisley 75", "waller 75", "75"]) {
      expect([said, findCow([philly], names, said)]).toEqual([said, { cow: philly }]);
    }
  });
});
