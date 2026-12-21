import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";

const state = vi.hoisted(() => ({
  token: undefined as Record<string, unknown> | undefined,
  tables: {} as Record<string, readonly unknown[]>,
}));
vi.mock("@/lib/board-store", () => ({ authorizeBoardRequest: async () => state.token }));
vi.mock("@/lib/credential-store", () => ({ database: () => ({}) }));
vi.mock("@galaxy-farm/infra-db", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  repositoryFor: (_db: unknown, table: string) => ({ list: async () => state.tables[table] ?? [] }),
}));

const route = await import("../app/api/board/v1/animal/route.js");

const P = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const base = { propertyId: P, createdAt: new Date(0), updatedAt: new Date(0) };
const PERSON = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5FU1",
  propertyId: P,
  label: "Hive",
  createdAt: new Date(),
  createdBy: "01ARZ3NDEKTSV4RRFFQ69G5FU1",
  via: "hive",
  role: "owner",
};
const cow = (id: string, over: Partial<Animal>) =>
  ({
    ...base,
    id,
    species: "cattle",
    sex: "female",
    dobIsEstimate: false,
    status: "active",
    ownership: "own",
    safetyLevel: 1,
    photoKeys: [],
    ...over,
  }) as Animal;
const ANDROMEDA = cow("01ARZ3NDEKTSV4RRFFQ69G5A01", { name: "Andromeda", tagNumber: "6001A" });
const CALF = cow("01ARZ3NDEKTSV4RRFFQ69G5A02", { name: "Nova", dob: new Date("2026-03-01") });
const BULL = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5E01",
  name: "ZNT Montego Bay",
  regNumber: "123",
  geneticTests: [],
  breedComposition: [],
};

const req = (q: string) =>
  new Request(`https://farm.example/api/board/v1/animal?${q}`, {
    headers: { Authorization: "Hive x" },
  });

beforeEach(() => {
  state.token = PERSON;
  state.tables = {
    animals: [ANDROMEDA, CALF],
    contacts: [],
    externalAnimals: [BULL],
    cattleProfiles: [
      {
        ...base,
        id: "p1",
        animalId: ANDROMEDA.id,
        registrations: [],
        breedComposition: [],
        geneticTests: [],
        sire: { kind: "external", id: BULL.id },
      },
      {
        ...base,
        id: "p2",
        animalId: CALF.id,
        registrations: [],
        breedComposition: [],
        geneticTests: [],
        dam: { kind: "animal", id: ANDROMEDA.id },
      },
    ],
  };
});

describe("GET /api/board/v1/animal", () => {
  it("gives a cow's sire and calves by her name", async () => {
    const response = await route.GET(req("animal=andromeda"));
    expect(response.status).toBe(200);
    const { animal } = await response.json();
    expect(animal.sire).toMatchObject({ name: "ZNT Montego Bay", regNumber: "123", onFarm: false });
    expect(animal.calves[0]).toContain("Nova");
  });

  it("says when nothing matches", async () => {
    expect((await route.GET(req("animal=zzz"))).status).toBe(404);
  });
});

describe("pets", () => {
  it("finds a cat by name and gives her birth date", async () => {
    state.tables.animals = [
      cow("01ARZ3NDEKTSV4RRFFQ69G5A09", {
        name: "Athena",
        species: "cat",
        dob: new Date("2021-05-01"),
      }),
    ];
    const { animal } = await (await route.GET(req("animal=athena"))).json();
    expect(animal).toMatchObject({ species: "cat", born: "2021-05-01" });
  });
});
