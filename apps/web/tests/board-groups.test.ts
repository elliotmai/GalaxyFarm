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
const { breederGroups } = await import("../lib/breeder-groups.js");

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
  it("puts an owner in with a head count, their returning cow by tag, and makes no stand-ins", async () => {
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
      added: [{ tag: "B7", returning: true }],
      unmatched: ["B9"],
      headCount: 4,
    });
    // A dry run writes nothing.
    expect(
      await repositoryFor<GroupDropOff>(db, "groupDropOffs").list({ propertyId: PROPERTY }),
    ).toEqual([]);
    const before = await repositoryFor<Animal>(db, "animals").list({ propertyId: PROPERTY });

    const saved = await addBoardOwner(OWNER, GROUP, input, NOW, db);
    expect(saved).toMatchObject({ ok: true, saved: true, headCount: 4 });
    const [drop] = await repositoryFor<GroupDropOff>(db, "groupDropOffs").list({
      propertyId: PROPERTY,
    });
    expect(drop).toMatchObject({
      groupId: GROUP,
      ownerId: BUTCH,
      service: "full",
      expectedHead: 4,
    });
    // Only the cow already in their herd is on it; nobody made stand-ins.
    expect(drop?.animalIds).toHaveLength(1);
    const animals = await repositoryFor<Animal>(db, "animals").list({ propertyId: PROPERTY });
    expect(animals).toHaveLength(before.length);
    expect(animals.find((animal) => animal.id === drop?.animalIds[0])).toMatchObject({
      status: "expected",
      ownerId: BUTCH,
    });

    // The same keyed write again (a retried confirm) changes nothing.
    const again = await addBoardOwner(OWNER, GROUP, input, NOW, db);
    expect(again).toMatchObject({ ok: true, saved: false, already: ["B7"], headCount: 4 });

    const read = await boardGroups(OWNER, NOW, db);
    expect(read.groups[0]).toMatchObject({
      name: "December Group",
      startsOn: "2026-12-02",
      current: true,
      headCount: 4,
      owners: [{ owner: "Butch Walker", droppedOffOn: "2026-12-02", head: 4 }],
    });
    expect(read.customers).toEqual([{ id: BUTCH, name: "Butch Walker", phone: "940 555 0101" }]);
  });

  it("makes a new owner when nobody on file matches, and sets their head the second time", async () => {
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
        head: 4,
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
      headBefore: 3,
    });
    const contacts = await repositoryFor<Contact>(db, "contacts").list({ propertyId: PROPERTY });
    expect(contacts.filter((contact) => contact.name === "Edwin Ruiz")).toHaveLength(1);
  });

  it("refuses what the group screen would refuse", async () => {
    expect(await addBoardOwner(OWNER, GROUP, { ownerName: "Butch Walker" }, NOW, db)).toEqual({
      ok: false,
      error: "Say how many head they are bringing.",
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
    // The store reads the real clock; hold it inside the December group's breeding days.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-11T15:00:00Z") });
    try {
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
      const heats = await repositoryFor<HeatRecord>(db, "heatRecords").list({
        propertyId: PROPERTY,
      });
      expect(heats).toHaveLength(1);

      const bred = await logBoardBreeding(OWNER, { kind: "bred", tags: ["Y12"] }, during, db);
      expect(bred).toMatchObject({ ok: true, saved: true, logged: ["Y12"] });
      expect(
        await logBoardBreeding(OWNER, { kind: "bred", tags: ["Y12"] }, during, db),
      ).toMatchObject({
        saved: false,
        skipped: [expect.stringContaining("already bred")],
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

/**
 * The breeder's link sets groups up through the same writers (Eli,
 * 2026-12-10): a group, and who is coming with how many head, what the farm
 * does for them, and a note. It has no token, so it names its own stamp.
 */
describe("from the breeder's link", () => {
  const DAD = {
    propertyId: PROPERTY,
    deviceId: "breeder:01ARZ3NDEKTSV4RRFFQ69G5FK1",
    from: "the breeder's link",
  };
  // A later write wins; two at one instant from one device do not.
  const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
  const drops = async () =>
    (await repositoryFor<GroupDropOff>(db, "groupDropOffs").list({ propertyId: PROPERTY })).filter(
      (drop) => drop.deletedAt === undefined,
    );

  it("starts a group and puts a new owner in it, stamped with his link", async () => {
    const made = await createBoardGroup(
      DAD,
      { name: "January Group", startsOn: "2027-01-06", notes: "Fall calvers" },
      NOW,
      db,
    );
    expect(made).toMatchObject({ ok: true, saved: true, group: { name: "January Group" } });
    const groupId = (made as { group: { id: string } }).group.id;

    const added = await addBoardOwner(
      DAD,
      groupId,
      {
        ownerName: "Nell Ortega",
        phone: "940 555 0188",
        head: 6,
        service: "own_cidr",
        ownerPullsCidrs: true,
        notes: "Gate code is on the sheet",
      },
      NOW,
      db,
    );
    expect(added).toMatchObject({
      ok: true,
      saved: true,
      owner: { name: "Nell Ortega", new: true },
      dropOff: { new: true, service: "They do CIDRs" },
      headCount: 6,
    });

    const contacts = await repositoryFor<Contact>(db, "contacts").list({ propertyId: PROPERTY });
    const nell = contacts.find((contact) => contact.name === "Nell Ortega");
    expect(nell).toMatchObject({ tags: ["customer"], notes: "Added from the breeder's link" });
    const [drop] = (await drops()).filter((candidate) => candidate.groupId === groupId);
    expect(drop).toMatchObject({
      ownerId: nell?.id,
      expectedHead: 6,
      service: "own_cidr",
      ownerPullsCidrs: true,
      notes: "Gate code is on the sheet",
    });

    // Whose write it was is on the record's field stamps.
    const stamps = await client.query("select * from sync_field_meta where record_id = $1", [
      groupId,
    ]);
    expect(JSON.stringify(stamps.rows)).toContain(DAD.deviceId);

    // The group screen and Hive read it back with what a form needs to change it.
    const read = await boardGroups(OWNER, NOW, db);
    expect(read.groups.find((group) => group.id === groupId)).toMatchObject({
      notes: "Fall calvers",
      owners: [{ owner: "Nell Ortega", head: 6, serviceKey: "own_cidr", ownerPullsCidrs: true }],
    });
  });

  it("changes somebody already in the group and never adds them twice", async () => {
    await addBoardOwner(DAD, GROUP, { ownerId: BUTCH, head: 3, notes: "Two are heifers" }, NOW, db);
    const changed = await addBoardOwner(
      DAD,
      GROUP,
      { ownerId: BUTCH, head: 5, service: "own_cidr_lutalyse", clearNotes: true },
      later(1),
      db,
    );
    expect(changed).toMatchObject({
      ok: true,
      saved: true,
      dropOff: { new: false, service: "They do CIDRs and Lutalyse" },
      headCount: 5,
      headBefore: 3,
    });
    const all = await drops();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ expectedHead: 5, service: "own_cidr_lutalyse" });
    expect(all[0]?.notes).toBeUndefined();

    // A note not sent is kept; who pulls the CIDRs is a change of its own.
    await addBoardOwner(DAD, GROUP, { ownerId: BUTCH, head: 5, notes: "Call first" }, later(2), db);
    await addBoardOwner(DAD, GROUP, { ownerId: BUTCH, head: 5, service: "own_cidr" }, later(3), db);
    const pulls = await addBoardOwner(
      DAD,
      GROUP,
      { ownerId: BUTCH, head: 5, service: "own_cidr", ownerPullsCidrs: true },
      later(4),
      db,
    );
    expect(pulls).toMatchObject({ ok: true, saved: true });
    expect((await drops())[0]).toMatchObject({ notes: "Call first", ownerPullsCidrs: true });
  });

  it("takes the day and the place for breeding at their farm", async () => {
    expect(
      await addBoardOwner(DAD, GROUP, { ownerId: BUTCH, head: 8, service: "on_site" }, NOW, db),
    ).toEqual({ ok: false, error: "Breeding at their farm needs the day and the place." });

    const visit = await addBoardOwner(
      DAD,
      GROUP,
      {
        ownerId: BUTCH,
        head: 8,
        service: "on_site",
        breedingOn: "2026-12-12",
        site: "North lot, off the county road",
      },
      NOW,
      db,
    );
    expect(visit).toMatchObject({
      ok: true,
      saved: true,
      dropOff: { service: "Breeding at their farm", droppedOffOn: "2026-12-12" },
    });
    const [onSite] = await drops();
    expect(onSite).toMatchObject({ service: "on_site", site: "North lot, off the county road" });
    expect(onSite?.breedingOn?.getTime()).toBe(onSite?.droppedOffOn.getTime());
    expect(onSite?.pickUpOn).toBeUndefined();

    // His form reads the visit back, to change it.
    const read = await breederGroups(PROPERTY, NOW, db);
    expect(read.groups[0]?.owners[0]).toMatchObject({
      serviceKey: "on_site",
      breedingOn: "2026-12-12",
      site: "North lot, off the county road",
    });

    // The place alone is a change. The day is kept when it is not sent again.
    const moved = await addBoardOwner(
      DAD,
      GROUP,
      { ownerId: BUTCH, head: 8, service: "on_site", site: "South trap" },
      later(1),
      db,
    );
    expect(moved).toMatchObject({ ok: true, saved: true, dropOff: { droppedOffOn: "2026-12-12" } });
    expect((await drops())[0]).toMatchObject({ site: "South trap" });

    // A visit day sent for cows that are coming here is refused, not dropped.
    expect(
      await addBoardOwner(
        DAD,
        GROUP,
        { ownerId: BUTCH, head: 8, service: "full", breedingOn: "2026-12-12" },
        later(2),
        db,
      ),
    ).toEqual({
      ok: false,
      error: "A breeding day and a place go with breeding at their farm (service on_site).",
    });
    // So is a place on its own.
    expect(
      await addBoardOwner(
        DAD,
        GROUP,
        { ownerId: BUTCH, head: 8, service: "full", site: "North lot" },
        later(2),
        db,
      ),
    ).toMatchObject({ ok: false });

    // Bringing them here after all: the visit day and the place come off, and
    // with no day said they are down for the group's start, not the visit day.
    const back = await addBoardOwner(
      DAD,
      GROUP,
      { ownerId: BUTCH, head: 8, service: "full" },
      later(3),
      db,
    );
    expect(back).toMatchObject({ ok: true, saved: true, dropOff: { droppedOffOn: "2026-12-02" } });
    const [here] = await drops();
    expect(here).toMatchObject({ service: "full" });
    expect(here?.breedingOn).toBeUndefined();
    expect(here?.site).toBeUndefined();
  });

  it("never leaves 'they pull the CIDRs' waiting behind another service", async () => {
    await addBoardOwner(
      DAD,
      GROUP,
      { ownerId: BUTCH, head: 5, service: "own_cidr", ownerPullsCidrs: true },
      NOW,
      db,
    );
    await addBoardOwner(DAD, GROUP, { ownerId: BUTCH, head: 5, service: "full" }, later(1), db);
    expect((await drops())[0]?.ownerPullsCidrs).toBeUndefined();
    // Back to their own CIDRs with nothing said: the farm pulls them.
    await addBoardOwner(DAD, GROUP, { ownerId: BUTCH, head: 5, service: "own_cidr" }, later(2), db);
    expect((await drops())[0]).toMatchObject({ service: "own_cidr", ownerPullsCidrs: false });

    // An entry saved before this, with the tick left on behind "Everything here".
    const repo = repositoryFor<GroupDropOff>(db, "groupDropOffs");
    const [stale] = await drops();
    await repo.save({ ...stale!, service: "full", ownerPullsCidrs: true });
    await addBoardOwner(DAD, GROUP, { ownerId: BUTCH, head: 5, service: "own_cidr" }, later(3), db);
    expect((await drops())[0]).toMatchObject({ service: "own_cidr", ownerPullsCidrs: false });
  });

  it("takes a new drop-off day alone as a change, and the same day again as none", async () => {
    await addBoardOwner(DAD, GROUP, { ownerId: BUTCH, head: 3 }, NOW, db);
    const moved = await addBoardOwner(
      DAD,
      GROUP,
      { ownerId: BUTCH, head: 3, droppedOffOn: "2026-12-04" },
      later(1),
      db,
    );
    expect(moved).toMatchObject({ ok: true, saved: true, dropOff: { droppedOffOn: "2026-12-04" } });
    expect(
      await addBoardOwner(
        DAD,
        GROUP,
        { ownerId: BUTCH, head: 3, droppedOffOn: "2026-12-04" },
        later(2),
        db,
      ),
    ).toMatchObject({ ok: true, saved: false });
  });

  it("says which refusal it was, for a screen that words it itself", async () => {
    const entry = { head: 2 };
    expect(
      await addBoardOwner(DAD, "01ARZ3NDEKTSV4RRFFQ69G5FG9", { ...entry, ownerId: BUTCH }, NOW, db),
    ).toMatchObject({ ok: false, code: "no_group" });
    expect(
      await addBoardOwner(DAD, GROUP, { ...entry, ownerId: "01ARZ3NDEKTSV4RRFFQ69G5FC9" }, NOW, db),
    ).toMatchObject({ ok: false, code: "no_owner" });
    // Somebody on file who is no customer, and has nothing down in the group.
    await repositoryFor<Contact>(db, "contacts").save({
      ...base,
      id: "01ARZ3NDEKTSV4RRFFQ69G5FC3" as Ulid,
      name: "Ike Brandt",
      tags: ["vet"],
      phones: [],
      emails: [],
    } as Contact);
    expect(
      await addBoardOwner(DAD, GROUP, { ...entry, ownerId: "01ARZ3NDEKTSV4RRFFQ69G5FC3" }, NOW, db),
    ).toMatchObject({ ok: false, code: "no_owner" });
    await repositoryFor<Contact>(db, "contacts").save({
      ...base,
      id: "01ARZ3NDEKTSV4RRFFQ69G5FC2" as Ulid,
      name: "Butch Walker",
      tags: ["customer"],
      phones: [],
      emails: [],
    } as Contact);
    expect(
      await addBoardOwner(DAD, GROUP, { ...entry, ownerName: "Butch Walker" }, NOW, db),
    ).toMatchObject({ ok: false, code: "which_owner" });
    expect(await drops()).toHaveLength(0);
  });

  it("still changes somebody in the group after their card was marked or their tag came off", async () => {
    await addBoardOwner(DAD, GROUP, { ownerId: BUTCH, head: 3 }, NOW, db);
    const butch = await repositoryFor<Contact>(db, "contacts").findById(BUTCH);
    await repositoryFor<Contact>(db, "contacts").save({ ...butch!, doNotBook: true, tags: [] });

    expect(
      await addBoardOwner(DAD, GROUP, { ownerId: BUTCH, head: 4 }, later(1), db),
    ).toMatchObject({ ok: true, saved: true, headCount: 4, headBefore: 3 });
    expect(await drops()).toHaveLength(1);
  });

  it("refuses a new booking for an owner whose card says not to", async () => {
    const butch = await repositoryFor<Contact>(db, "contacts").findById(BUTCH);
    await repositoryFor<Contact>(db, "contacts").save({ ...butch!, doNotBook: true });
    expect(await addBoardOwner(DAD, GROUP, { ownerId: BUTCH, head: 2 }, NOW, db)).toEqual({
      ok: false,
      error: 'Butch Walker is marked "Don\'t take their cattle".',
    });
    expect(await drops()).toHaveLength(0);
  });

  it("shows him owners by name only, and tells two of one name apart", async () => {
    await repositoryFor<Contact>(db, "contacts").save({
      ...base,
      id: "01ARZ3NDEKTSV4RRFFQ69G5FC2" as Ulid,
      name: "Butch Walker",
      tags: ["customer"],
      phones: [{ label: "Mobile", number: "(817) 555-0177" }],
      emails: [],
    } as Contact);
    await addBoardOwner(DAD, GROUP, { ownerId: BUTCH, head: 4 }, NOW, db);

    const view = await breederGroups(PROPERTY, NOW, db);
    expect(view.customers.map((customer) => customer.label).sort()).toEqual([
      "Butch Walker (phone ending 0101)",
      "Butch Walker (phone ending 0177)",
    ]);
    // No whole phone number leaves the server.
    expect(JSON.stringify(view)).not.toMatch(/555/);
    expect(view.groups[0]).toMatchObject({
      name: "December Group",
      startsOn: "2026-12-02",
      // Nine days after the CIDRs go in: the Friday, for a Wednesday start.
      ownerDropDay: "2026-12-11",
      headCount: 4,
      owners: [{ owner: "Butch Walker", head: 4, serviceKey: "full", pickedUp: false }],
    });
  });
});
