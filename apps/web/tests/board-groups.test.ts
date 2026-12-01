import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Contact, Property, Ulid } from "@galaxy-farm/core";
import { repositoryFor, type Database } from "@galaxy-farm/infra-db";
import type { BreedingGroup, GroupDropOff, HeatRecord } from "@galaxy-farm/module-cattle";

import type { ApiToken } from "../lib/api-token-store.js";

/**
 * The breeding groups through the board API, against real Postgres (spec
 * §4.3, §5.2): what Hive's chatbot reads and writes when somebody says who is
 * coming in the next group. What only a database can say: that the writes
 * land through the push path as the group screen reads them, that the same
 * keyed write twice adds nothing, and that only owners and members may.
 */

vi.mock("@/lib/change-stamp", async () => {
  const { applyPush } = await import("@galaxy-farm/infra-db");
  return {
    applyPushAndMark: (...args: Parameters<typeof applyPush>) => applyPush(...args),
    markChanged: async () => undefined,
    currentStamp: async () => undefined,
  };
});

const {
  addBoardOurCows,
  addBoardOwner,
  boardGroups,
  createBoardGroup,
  groupAccess,
  keyedId,
  logBoardBreeding,
} = await import("../lib/board-groups.js");

const MIGRATIONS_DIR = join(process.cwd(), "packages/infrastructure/db/migrations");
const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ELI = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const GROUP = "01ARZ3NDEKTSV4RRFFQ69G5FG1" as Ulid;
const BUTCH = "01ARZ3NDEKTSV4RRFFQ69G5FC1" as Ulid;
const MADE = new Date("2026-11-01T12:00:00Z");
const NOW = new Date("2026-11-30T18:00:00Z");
const KEY = "a1b2c3d4e5f6a7b8c9d0";

const token = (role?: string): ApiToken => ({
  id: ELI,
  propertyId: PROPERTY,
  label: "Hive",
  createdAt: NOW,
  createdBy: ELI,
  via: "hive",
  ...(role === undefined ? {} : { role }),
});
const OWNER = token("owner");

let client: PGlite;
let db: Database;

beforeAll(async () => {
  client = new PGlite();
  for (const file of readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    for (const statement of readFileSync(join(MIGRATIONS_DIR, file), "utf8")
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s !== "")) {
      await client.exec(statement);
    }
  }
  db = drizzle(client) as unknown as Database;
}, 60_000);

afterAll(async () => {
  await client.close();
});

const base = { propertyId: PROPERTY, createdAt: MADE, updatedAt: MADE };
const cow = (id: string, extra: Partial<Animal>) =>
  ({
    ...base,
    id: id as Ulid,
    species: "cattle",
    sex: "female",
    dobIsEstimate: true,
    status: "active",
    ownership: "owned",
    safetyLevel: 1,
    photoKeys: [],
    ...extra,
  }) as Animal;

beforeEach(async () => {
  await client.exec(
    "truncate table properties, users, contacts, animals, cattle_profiles, breeding_groups, group_drop_offs, heat_records, breeding_records, sync_field_meta, sync_audit",
  );
  await repositoryFor<Property>(db, "properties").save({
    id: PROPERTY,
    ...base,
    name: "Home place",
    timezone: "America/Chicago",
    latitude: 33.05,
    longitude: -97.44,
  } as Property);
  await repositoryFor<BreedingGroup>(db, "breedingGroups").save({
    ...base,
    id: GROUP,
    name: "December Group",
    startsOn: new Date("2026-12-02T18:00:00Z"),
    animalIds: [],
  } as BreedingGroup);
  await repositoryFor<Contact>(db, "contacts").save({
    ...base,
    id: BUTCH,
    name: "Butch Walker",
    tags: ["customer"],
    phones: [{ label: "Mobile", number: "940 555 0101" }],
    emails: [],
  } as Contact);
  // Butch brought her last round; she went home.
  await repositoryFor<Animal>(db, "animals").save(
    cow("01ARZ3NDEKTSV4RRFFQ69G5FA1", {
      tagNumber: "B7",
      ownership: "client",
      ownerId: BUTCH,
      status: "departed",
    }),
  );
  await repositoryFor<Animal>(db, "animals").save(
    cow("01ARZ3NDEKTSV4RRFFQ69G5FA2", { tagNumber: "Y12" }),
  );
});

describe("who may", () => {
  it("lets owners and members through Hive, and nobody else", () => {
    expect(groupAccess(OWNER, "records.write", NOW)).toBe(true);
    expect(groupAccess(token("member"), "records.write", NOW)).toBe(true);
    expect(groupAccess(token("housesitter"), "records.read", NOW)).toBe(false);
    expect(groupAccess(token("customer"), "records.read", NOW)).toBe(false);
    // The household screen (no role) and a minted fridge token.
    expect(groupAccess(token(), "records.read", NOW)).toBe(false);
    const { via: _via, ...minted } = OWNER;
    expect(groupAccess(minted, "records.read", NOW)).toBe(false);
  });
});

describe("adding who is coming", () => {
  it("puts a known owner in by name, a returning cow by tag, new tags and head as expected cows", async () => {
    const input = {
      ownerName: "butch walker",
      tags: ["B7", "B9"],
      head: 4,
      key: KEY,
      at: NOW.getTime(),
    };
    const draft = await addBoardOwner(OWNER, GROUP, { ...input, dryRun: true }, NOW, db);
    expect(draft).toMatchObject({
      ok: true,
      saved: false,
      owner: { id: BUTCH, name: "Butch Walker", new: false },
      dropOff: { new: true, droppedOffOn: "2026-12-02", service: "Everything here" },
      added: [
        { tag: "B7", returning: true },
        { tag: "B9", returning: false },
        { tag: "Butch cow 1", returning: false },
        { tag: "Butch cow 2", returning: false },
      ],
      headCount: 4,
    });
    // A dry run writes nothing.
    expect(
      await repositoryFor<GroupDropOff>(db, "groupDropOffs").list({ propertyId: PROPERTY }),
    ).toEqual([]);

    const saved = await addBoardOwner(OWNER, GROUP, input, NOW, db);
    expect(saved).toMatchObject({ ok: true, saved: true, headCount: 4 });
    const [drop] = await repositoryFor<GroupDropOff>(db, "groupDropOffs").list({
      propertyId: PROPERTY,
    });
    expect(drop).toMatchObject({ groupId: GROUP, ownerId: BUTCH, service: "full" });
    expect(drop?.animalIds).toHaveLength(4);
    const animals = await repositoryFor<Animal>(db, "animals").list({ propertyId: PROPERTY });
    const theirs = animals.filter((animal) => drop?.animalIds.includes(animal.id));
    expect(theirs.every((animal) => animal.status === "expected" && animal.ownerId === BUTCH)).toBe(
      true,
    );

    // The same keyed write again (a retried confirm) adds nothing.
    const again = await addBoardOwner(OWNER, GROUP, input, NOW, db);
    expect(again).toMatchObject({
      ok: true,
      saved: false,
      already: ["B7", "B9", "Butch cow 1", "Butch cow 2"],
    });
    const [after] = await repositoryFor<GroupDropOff>(db, "groupDropOffs").list({
      propertyId: PROPERTY,
    });
    expect(after?.animalIds).toHaveLength(4);

    const read = await boardGroups(OWNER, NOW, db);
    expect(read.groups[0]).toMatchObject({
      name: "December Group",
      startsOn: "2026-12-02",
      current: true,
      headCount: 4,
      owners: [{ owner: "Butch Walker", droppedOffOn: "2026-12-02" }],
    });
    expect(read.customers).toEqual([{ id: BUTCH, name: "Butch Walker", phone: "940 555 0101" }]);
  });

  it("makes a new owner when nobody on file matches, and adds to their drop-off the second time", async () => {
    const first = await addBoardOwner(
      OWNER,
      GROUP,
      {
        ownerName: "Edwin Ruiz",
        phone: "512 555 0199",
        head: 3,
        droppedOffOn: "2026-12-01",
        key: KEY,
        at: NOW.getTime(),
      },
      NOW,
      db,
    );
    expect(first).toMatchObject({
      ok: true,
      saved: true,
      owner: { name: "Edwin Ruiz", new: true },
    });
    const second = await addBoardOwner(
      OWNER,
      GROUP,
      {
        ownerName: "Edwin",
        phone: "(512) 555-0199",
        tags: ["E4"],
        key: "f".repeat(20),
        at: NOW.getTime(),
      },
      NOW,
      db,
    );
    expect(second).toMatchObject({
      ok: true,
      saved: true,
      owner: { name: "Edwin Ruiz", new: false },
      dropOff: { new: false, droppedOffOn: "2026-12-01" },
      headCount: 4,
    });
    const contacts = await repositoryFor<Contact>(db, "contacts").list({ propertyId: PROPERTY });
    expect(contacts.filter((contact) => contact.name === "Edwin Ruiz")).toHaveLength(1);
  });

  it("refuses what the group screen would refuse", async () => {
    expect(await addBoardOwner(OWNER, GROUP, { ownerName: "Butch Walker" }, NOW, db)).toEqual({
      ok: false,
      error: "Give their cows' tags or how many head.",
    });
    expect(
      await addBoardOwner(
        OWNER,
        GROUP,
        { ownerName: "Butch Walker", head: 2, pickUpOn: "2026-11-01" },
        NOW,
        db,
      ),
    ).toMatchObject({ ok: false });
    expect(
      await addBoardOwner(
        OWNER,
        "01ARZ3NDEKTSV4RRFFQ69G5FZZ",
        { ownerName: "X", head: 1 },
        NOW,
        db,
      ),
    ).toMatchObject({
      ok: false,
      error: expect.stringContaining("No such group"),
    });
  });
});

describe("groups and our own cows", () => {
  it("starts a new group once per key, and puts our cows in by tag", async () => {
    const input = { name: "February Group", startsOn: "2027-02-03", key: KEY, at: NOW.getTime() };
    const made = await createBoardGroup(OWNER, input, NOW, db);
    expect(made).toMatchObject({
      ok: true,
      saved: true,
      group: { name: "February Group", startsOn: "2027-02-03" },
    });
    expect(await createBoardGroup(OWNER, input, NOW, db)).toMatchObject({ ok: true, saved: false });
    expect(keyedId(KEY, NOW.getTime(), 0)).toBe((made as { group: { id: string } }).group.id);

    const ours = await addBoardOurCows(OWNER, GROUP, { tags: ["y12", "Z99"] }, NOW, db);
    expect(ours).toMatchObject({ ok: true, saved: true, added: ["Y12"], unknown: ["Z99"] });
    const group = await repositoryFor<BreedingGroup>(db, "breedingGroups").findById(GROUP);
    expect(group?.animalIds).toEqual(["01ARZ3NDEKTSV4RRFFQ69G5FA2"]);
  });
});

describe("heats and breedings", () => {
  it("logs a heat once for a cow in the group being worked", async () => {
    await addBoardOurCows(OWNER, GROUP, { tags: ["Y12"] }, NOW, db);
    const during = new Date("2026-12-11T15:00:00Z");
    const input = { kind: "heat" as const, tags: ["Y12", "Q1"], standing: true };
    const logged = await logBoardBreeding(OWNER, input, during, db);
    expect(logged).toMatchObject({ ok: true, saved: true, logged: ["Y12"], unknown: ["Q1"] });
    const again = await logBoardBreeding(OWNER, input, during, db);
    expect(again).toMatchObject({
      ok: true,
      saved: false,
      logged: [],
      skipped: [expect.stringContaining("Y12")],
    });
    const heats = await repositoryFor<HeatRecord>(db, "heatRecords").list({ propertyId: PROPERTY });
    expect(heats).toHaveLength(1);

    const bred = await logBoardBreeding(OWNER, { kind: "bred", tags: ["Y12"] }, during, db);
    expect(bred).toMatchObject({ ok: true, saved: true, logged: ["Y12"] });
    expect(
      await logBoardBreeding(OWNER, { kind: "bred", tags: ["Y12"] }, during, db),
    ).toMatchObject({
      saved: false,
      skipped: [expect.stringContaining("already bred")],
    });
  });
});
