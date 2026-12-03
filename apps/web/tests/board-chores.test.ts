import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { ChoreTemplate, Property, Task, Ulid, Zone } from "@galaxy-farm/core";
import { repositoryFor, users, type Database } from "@galaxy-farm/infra-db";

import type { ApiToken } from "../lib/api-token-store.js";

/**
 * Managing chores through the board API, against real Postgres (spec §4.3,
 * §6): what Hive's chatbot reads and writes when somebody says "add a chore",
 * "move that to Friday" or "give it to Sam". What only a database can say:
 * that the writes land through the push path as the Chores page reads them,
 * that the same keyed add twice makes one chore, and that times land on the
 * farm's clock.
 */

vi.mock("@/lib/change-stamp", async () => {
  const { applyPush } = await import("@galaxy-farm/infra-db");
  return {
    applyPushAndMark: (...args: Parameters<typeof applyPush>) => applyPush(...args),
    markChanged: async () => undefined,
    currentStamp: async () => undefined,
  };
});

const { boardChoreList, changeBoardChore, createBoardChore, oneOffDueAt, timeOfDayOf } =
  await import("../lib/board-chores.js");

const MIGRATIONS_DIR = join(process.cwd(), "packages/infrastructure/db/migrations");
const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ELI = "01ARZ3NDEKTSV4RRFFQ69G5FE1" as Ulid;
const SAM = "01ARZ3NDEKTSV4RRFFQ69G5FS2" as Ulid;
const BARN = "01ARZ3NDEKTSV4RRFFQ69G5FZ1" as Ulid;
const MADE = new Date("2026-11-01T12:00:00Z");
// Noon in Texas, Wednesday 2 December. In the past: the push path clamps a
// write stamped in the future to the real clock, which would make two ties.
const NOW = new Date("2026-12-02T18:00:00Z");
const KEY = "a1b2c3d4e5f6a7b8c9d0";
// Changes come after the add: the push path keeps the newer of two writes to a field.
const LATER = new Date(NOW.getTime() + 60_000);
const TZ = "America/Chicago";

const OWNER: ApiToken = {
  id: ELI,
  propertyId: PROPERTY,
  label: "Hive",
  createdAt: NOW,
  createdBy: ELI,
  via: "hive",
  role: "owner",
};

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
const templates = () =>
  repositoryFor<ChoreTemplate>(db, "choreTemplates").list({ propertyId: PROPERTY });
const tasks = () => repositoryFor<Task>(db, "tasks").list({ propertyId: PROPERTY });

beforeEach(async () => {
  await client.exec(
    "truncate table properties, users, zones, chore_templates, tasks, sync_field_meta, sync_audit",
  );
  await repositoryFor<Property>(db, "properties").save({
    id: PROPERTY,
    ...base,
    name: "Home place",
    timezone: TZ,
  } as Property);
  await repositoryFor<Zone>(db, "zones").save({
    ...base,
    id: BARN,
    name: "Show Barn",
    type: "barn",
    indoor: true,
    baselineSafetyLevel: 1,
    waterSourceIds: [],
    resting: false,
    active: true,
  } as Zone);
  await db.insert(users).values([
    { id: ELI, ...base, name: "Eli", email: "eli@example.invalid", role: "owner", active: true },
    { id: SAM, ...base, name: "Sam", email: "sam@example.invalid", role: "member", active: true },
    {
      id: "01ARZ3NDEKTSV4RRFFQ69G5FA3",
      ...base,
      name: "Pat",
      email: "pat@example.invalid",
      role: "customer",
      active: true,
    },
  ]);
});

describe("farm time", () => {
  it("puts a one-off chore's due time on the farm's clock", () => {
    // Evening is due by 8 pm in Texas: 02:00 UTC the next day.
    expect(oneOffDueAt("2026-12-04", "evening", TZ).toISOString()).toBe("2026-12-05T02:00:59.999Z");
    expect(timeOfDayOf(oneOffDueAt("2026-12-04", "evening", TZ), TZ)).toBe("evening");
    // No part of the day is the end of it, which reads back as any time.
    expect(timeOfDayOf(oneOffDueAt("2026-12-04", undefined, TZ), TZ)).toBeUndefined();
  });
});

describe("adding a chore", () => {
  it("adds a one-off chore for someone, and the same keyed add twice makes one", async () => {
    const input = {
      title: "Fix the gate latch",
      dueOn: "2026-12-04",
      timeOfDay: "morning",
      zone: "show barn",
      assignee: "sam",
      key: KEY,
      at: NOW.getTime(),
    };
    const draft = await createBoardChore(OWNER, { ...input, dryRun: true }, NOW, db);
    expect(draft).toMatchObject({
      ok: true,
      saved: false,
      kind: "oneOff",
      chore: {
        title: "Fix the gate latch",
        dueOn: "2026-12-04",
        timeOfDay: "morning",
        zone: "Show Barn",
        assignedTo: { id: SAM, name: "Sam" },
      },
    });
    expect(await tasks()).toEqual([]);

    expect(await createBoardChore(OWNER, input, NOW, db)).toMatchObject({ ok: true, saved: true });
    expect(await createBoardChore(OWNER, input, NOW, db)).toMatchObject({ ok: true, saved: false });
    const [task, ...more] = await tasks();
    expect(more).toEqual([]);
    expect(task).toMatchObject({ title: "Fix the gate latch", assignedTo: SAM, zoneId: BARN });
    // Late after 11 in Texas.
    expect(task?.dueAt.toISOString()).toBe("2026-12-04T17:00:59.999Z");
  });

  it("adds a repeating chore on weekdays", async () => {
    const saved = await createBoardChore(
      OWNER,
      { title: "Clean water troughs", repeat: "weekly", days: [4, 1, 1], timeOfDay: "evening" },
      NOW,
      db,
    );
    expect(saved).toMatchObject({
      ok: true,
      saved: true,
      kind: "repeating",
      chore: { when: "Every Monday, Thursday", days: [1, 4], active: true },
    });
    const [template] = await templates();
    expect(template).toMatchObject({ recurrence: "weekly", recurrenceDays: [1, 4] });
  });

  it("refuses what the Chores page would refuse", async () => {
    expect(await createBoardChore(OWNER, { title: "" }, NOW, db)).toMatchObject({ ok: false });
    expect(
      await createBoardChore(OWNER, { title: "Trim hooves", repeat: "weekly" }, NOW, db),
    ).toEqual({ ok: false, error: "Say which weekdays (0 is Sunday)." });
    expect(
      await createBoardChore(
        OWNER,
        { title: "Trim hooves", repeat: "daily", assignee: "Sam" },
        NOW,
        db,
      ),
    ).toEqual({ ok: false, error: "Only a one-off chore can be assigned to someone." });
    // Customers can't be given chores.
    expect(
      await createBoardChore(OWNER, { title: "Haul hay", assignee: "Pat" }, NOW, db),
    ).toMatchObject({
      ok: false,
    });
    expect(
      await createBoardChore(OWNER, { title: "Haul hay", dueOn: "2026-02-30" }, NOW, db),
    ).toEqual({ ok: false, error: "Give the day as YYYY-MM-DD." });
  });
});

describe("managing chores", () => {
  it("lists, reschedules, reassigns and deletes a one-off chore", async () => {
    await createBoardChore(
      OWNER,
      { title: "Fix the gate latch", dueOn: "2026-12-04", key: KEY, at: NOW.getTime() },
      NOW,
      db,
    );
    const list = await boardChoreList(OWNER, NOW, db);
    expect(list.date).toBe("2026-12-02");
    expect(list.people.map((p) => p.name)).toEqual(["Eli", "Sam"]);
    expect(list.zones).toEqual([{ id: BARN, name: "Show Barn" }]);
    const id = list.oneOff[0]!.id;

    const moved = await changeBoardChore(
      OWNER,
      id,
      { dueOn: "2026-12-05", timeOfDay: "evening", assignee: "Eli" },
      LATER,
      db,
    );
    expect(moved).toMatchObject({
      ok: true,
      saved: true,
      changed: ["day", "assignee"],
      chore: { dueOn: "2026-12-05", timeOfDay: "evening", assignedTo: { name: "Eli" } },
    });
    // Sending the same change again (a retried confirm) is fine and does nothing.
    expect(
      await changeBoardChore(
        OWNER,
        id,
        { dueOn: "2026-12-05", timeOfDay: "evening", assignee: "Eli" },
        LATER,
        db,
      ),
    ).toMatchObject({ ok: true, saved: false, changed: [] });

    expect(
      await changeBoardChore(OWNER, id, { assignee: null }, new Date(LATER.getTime() + 60_000), db),
    ).toMatchObject({
      ok: true,
      changed: ["assignee"],
    });
    expect((await tasks())[0]?.assignedTo).toBeUndefined();

    expect(await changeBoardChore(OWNER, id, { remove: true }, LATER, db)).toMatchObject({
      ok: true,
      saved: true,
      removed: true,
    });
    expect(await tasks()).toEqual([]);
    expect(await changeBoardChore(OWNER, id, { remove: true }, LATER, db)).toEqual({
      ok: false,
      notFound: true,
    });
  });

  it("pauses, changes the days of, and deletes a repeating chore", async () => {
    await createBoardChore(OWNER, { title: "Clean troughs", repeat: "daily" }, NOW, db);
    const id = (await boardChoreList(OWNER, NOW, db)).repeating[0]!.id;

    expect(
      await changeBoardChore(
        OWNER,
        id,
        { repeat: "monthly", days: [1, 15], active: false },
        LATER,
        db,
      ),
    ).toMatchObject({
      ok: true,
      changed: ["days", "paused"],
      chore: { when: "On the 1, 15 of each month", active: false },
    });
    expect(await changeBoardChore(OWNER, id, { dueOn: "2026-12-04" }, LATER, db)).toMatchObject({
      ok: false,
    });
    expect(
      await changeBoardChore(OWNER, id, { title: "Clean troughs", dryRun: true }, LATER, db),
    ).toEqual({
      ok: false,
      error: "Nothing to change.",
    });
    expect(await changeBoardChore(OWNER, id, { remove: true }, LATER, db)).toMatchObject({
      removed: true,
    });
    expect(await templates()).toEqual([]);
  });

  it("does not manage a ticked occurrence or another farm's chore", async () => {
    await repositoryFor<Task>(db, "tasks").save({
      ...base,
      id: "01ARZ3NDEKTSV4RRFFQ69G5FT1" as Ulid,
      templateId: "01ARZ3NDEKTSV4RRFFQ69G5FT9" as Ulid,
      title: "Ticked from a template",
      dueAt: NOW,
      completedAt: NOW,
    } as Task);
    expect((await boardChoreList(OWNER, NOW, db)).oneOff).toEqual([]);
    expect(
      await changeBoardChore(OWNER, "01ARZ3NDEKTSV4RRFFQ69G5FT1", { title: "x" }, LATER, db),
    ).toEqual({ ok: false, notFound: true });
    expect(
      await changeBoardChore(
        { ...OWNER, propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FP9" as Ulid },
        BARN,
        { title: "x" },
        NOW,
        db,
      ),
    ).toEqual({ ok: false, notFound: true });
    expect(await changeBoardChore(OWNER, "../etc", { title: "x" }, LATER, db)).toEqual({
      ok: false,
      notFound: true,
    });
  });
});
