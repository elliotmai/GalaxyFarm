import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { feedingChoreId } from "@galaxy-farm/core";
import type {
  Animal,
  ChoreTemplate,
  Contact,
  FeedingPlan,
  Property,
  Task,
  Ulid,
} from "@galaxy-farm/core";
import { repositoryFor, type Database } from "@galaxy-farm/infra-db";
import type { CareGuide, GuideSection } from "@galaxy-farm/module-housesitting";
import type { HealthRecord } from "@galaxy-farm/module-cattle";

import {
  guideForSitter,
  guideIncludes,
  sitterView,
  tickChore,
  visibleToSitter,
} from "../lib/sitter-store.js";
import { zonedNoon } from "../lib/farm-time.js";

/**
 * What a housesitter's browser is given, and what it is not (spec §4.3, §5.10).
 *
 * Against real Postgres, because the property that matters is a property of
 * the reads themselves: `care.read` is not `records.read`, and the difference
 * has to be visible in what comes back from the database rather than in a
 * filter somebody could delete from a component while tidying.
 *
 * The tick is here for a different reason. It goes through the push path so
 * the row carries per-field write times, and the assertion below is that the
 * chore an owner's device pulls afterwards is the same chore the sitter
 * finished — not one that quietly un-ticks itself on the next merge.
 */

const MIGRATIONS_DIR = join(process.cwd(), "packages/infrastructure/db/migrations");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const OTHER_PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP2" as Ulid;
const SITTER = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const NOW = new Date("2026-06-15T12:00:00Z");

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5G${String(n).padStart(2, "0")}` as Ulid;

let client: PGlite;
let db: Database;

const base = (recordId: Ulid, propertyId: Ulid = PROPERTY) => ({
  id: recordId,
  propertyId,
  createdAt: NOW,
  updatedAt: NOW,
});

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

beforeEach(async () => {
  await client.exec(
    "truncate table properties, care_guides, guide_sections, zones, animals, zone_assignments, contacts, chore_templates, tasks, feeding_plans, feed_types, health_records, sync_field_meta, sync_audit",
  );
});

const saveGuide = (overrides: Partial<CareGuide> = {}) =>
  repositoryFor<CareGuide>(db, "careGuides").save({
    ...base(id(1)),
    title: "While we are away",
    includes: ["pens", "emergency_contacts"],
    active: true,
    ...overrides,
  } as CareGuide);

const saveContact = (recordId: Ulid, overrides: Partial<Contact>) =>
  repositoryFor<Contact>(db, "contacts").save({
    ...base(recordId),
    name: "Somebody",
    tags: [],
    phones: [],
    emails: [],
    ...overrides,
  } as Contact);

const saveAnimal = (recordId: Ulid, overrides: Partial<Animal>) =>
  repositoryFor<Animal>(db, "animals").save({
    ...base(recordId),
    species: "cattle",
    sex: "female",
    dobIsEstimate: false,
    status: "active",
    ownership: "own",
    safetyLevel: 1,
    photoKeys: [],
    ...overrides,
  } as Animal);

const saveHealth = (recordId: Ulid, animalId: Ulid) =>
  repositoryFor<HealthRecord>(db, "healthRecords").save({
    ...base(recordId),
    animalId,
    type: "vaccination",
    date: NOW,
    product: "Rabies",
  } as HealthRecord);

const TEMPLATE = id(50);

const saveTemplate = (overrides: Partial<ChoreTemplate> = {}) =>
  repositoryFor<ChoreTemplate>(db, "choreTemplates").save({
    ...base(TEMPLATE),
    title: "Feed the chickens",
    recurrence: "daily",
    recurrenceDays: [],
    active: true,
    ...overrides,
  } as ChoreTemplate);

describe("what reaches a sitter's browser", () => {
  it("serves the live guide and its sections, in order", async () => {
    await saveGuide();
    const sections = repositoryFor<GuideSection>(db, "guideSections");
    await sections.save({
      ...base(id(10)),
      careGuideId: id(1),
      title: "Second",
      bodyMarkdown: "b",
      order: 20,
    } as GuideSection);
    await sections.save({
      ...base(id(11)),
      careGuideId: id(1),
      title: "First",
      bodyMarkdown: "a",
      order: 10,
    } as GuideSection);

    const view = await sitterView(PROPERTY, db);

    expect(view.guide?.title).toBe("While we are away");
    expect(view.sections.map((section) => section.title)).toEqual(["First", "Second"]);
  });

  it("never serves a retired guide", async () => {
    // Switching one off is how somebody takes it out of use, and a sitter
    // still reading it would be following instructions nobody stands behind.
    await saveGuide({ active: false });

    const view = await sitterView(PROPERTY, db);

    expect(view.guide).toBeUndefined();
    expect(view.sections).toEqual([]);
  });

  it("leaves another guide's sections out", async () => {
    await saveGuide();
    await repositoryFor<GuideSection>(db, "guideSections").save({
      ...base(id(10)),
      careGuideId: id(99),
      title: "Someone else's",
      bodyMarkdown: "x",
      order: 0,
    } as GuideSection);

    expect((await sitterView(PROPERTY, db)).sections).toEqual([]);
  });

  it("hands over the emergency numbers and the vet, and nothing else in the CRM", async () => {
    await saveContact(id(20), { name: "Dr. Reyes", tags: ["vet"] });
    await saveContact(id(21), { name: "Next door", tags: ["emergency", "friend_family"] });
    await saveContact(id(22), { name: "The buyer", tags: ["buyer"], notes: "Slow payer" });

    const view = await sitterView(PROPERTY, db);

    expect(view.contacts.map((contact) => contact.name).sort()).toEqual(["Dr. Reyes", "Next door"]);
  });

  it("hands over the pets' treatments and not the herd's", async () => {
    await saveAnimal(id(30), { species: "dog", name: "Rusty" });
    await saveAnimal(id(31), { species: "cattle", name: "Dolly" });
    await saveHealth(id(40), id(30));
    await saveHealth(id(41), id(31));

    const view = await sitterView(PROPERTY, db);

    expect(view.petHealth.map((record) => record.animalId)).toEqual([id(30)]);
  });

  it("asks for no treatments at all when there are no pets", async () => {
    await saveAnimal(id(31), { species: "cattle", name: "Dolly" });
    await saveHealth(id(41), id(31));

    expect((await sitterView(PROPERTY, db)).petHealth).toEqual([]);
  });

  it("is scoped to the property, like everything else", async () => {
    await saveGuide({ id: id(2), propertyId: OTHER_PROPERTY, title: "Next door's guide" });
    await saveContact(id(20), { name: "Their vet", tags: ["vet"] });
    await repositoryFor<Contact>(db, "contacts").save({
      ...base(id(23), OTHER_PROPERTY),
      name: "Their neighbor",
      tags: ["emergency"],
      phones: [],
      emails: [],
    } as Contact);

    const view = await sitterView(PROPERTY, db);

    expect(view.guide).toBeUndefined();
    expect(view.contacts.map((contact) => contact.name)).toEqual(["Their vet"]);
  });
});

describe("guideForSitter", () => {
  const guide = (n: number, active: boolean, createdAt: Date) =>
    ({ id: id(n), active, createdAt }) as CareGuide;

  it("takes the oldest live one, so a second guide does not move somebody mid-visit", () => {
    const chosen = guideForSitter([
      guide(2, true, new Date("2026-06-10T00:00:00Z")),
      guide(1, true, new Date("2026-01-01T00:00:00Z")),
    ]);

    expect(chosen?.id).toBe(id(1));
  });

  it("skips a retired one even when it is the only one", () => {
    expect(guideForSitter([guide(1, false, NOW)])).toBeUndefined();
  });
});

describe("guideIncludes", () => {
  it("is false for a farm that has not written a guide", () => {
    // An honest "nothing here yet" beats a document assembled by default that
    // nobody has read.
    expect(guideIncludes(undefined, "pens")).toBe(false);
  });

  it("follows what the owner published", () => {
    const guide = { includes: ["pens"] } as unknown as CareGuide;

    expect(guideIncludes(guide, "pens")).toBe(true);
    expect(guideIncludes(guide, "chores")).toBe(false);
  });
});

describe("visibleToSitter", () => {
  it("passes the emergency subset and the vet, and refuses the rest", () => {
    expect(visibleToSitter({ tags: ["emergency"] })).toBe(true);
    expect(visibleToSitter({ tags: ["vet"] })).toBe(true);
    expect(visibleToSitter({ tags: ["buyer", "hauler"] })).toBe(false);
    expect(visibleToSitter({ tags: [] })).toBe(false);
  });
});

describe("ticking a chore", () => {
  it("writes the row already complete, rather than an empty one it then updates", async () => {
    await saveTemplate();
    const result = await tickChore(
      {
        propertyId: PROPERTY,
        actorId: SITTER,
        templateId: TEMPLATE,
        date: NOW,
        at: NOW,
        done: true,
      },
      db,
    );

    expect(result.ok).toBe(true);
    const saved = await repositoryFor<Task>(db, "tasks").list({ propertyId: PROPERTY });
    expect(saved).toHaveLength(1);
    expect(saved[0]?.completedAt).toEqual(NOW);
    expect(saved[0]?.completedBy).toBe(SITTER);
    expect(saved[0]?.title).toBe("Feed the chickens");
  });

  it("records per-field write times, so the owner's next edit merges by timestamp", async () => {
    // A row written around the push path has no field metadata, and the next
    // device to touch that task would win or lose the merge by accident.
    await saveTemplate();
    await tickChore(
      {
        propertyId: PROPERTY,
        actorId: SITTER,
        templateId: TEMPLATE,
        date: NOW,
        at: NOW,
        done: true,
      },
      db,
    );

    const meta = await client.query<{ count: number }>(
      "select count(*)::int as count from sync_field_meta",
    );
    expect(meta.rows[0]?.count).toBeGreaterThan(0);
  });

  it("un-ticks by naming the fields, not by leaving them out", async () => {
    // A key that is merely absent is not a change: dropping them would leave
    // the chore reading as done on every other device on the farm.
    await saveTemplate();
    const first = await tickChore(
      {
        propertyId: PROPERTY,
        actorId: SITTER,
        templateId: TEMPLATE,
        date: NOW,
        at: NOW,
        done: true,
      },
      db,
    );
    if (!first.ok) throw new Error("setup failed");

    const later = new Date(NOW.getTime() + 60_000);
    const undone = await tickChore(
      {
        propertyId: PROPERTY,
        actorId: SITTER,
        taskId: first.taskId,
        date: NOW,
        at: later,
        done: false,
      },
      db,
    );

    expect(undone.ok).toBe(true);
    const [task] = await repositoryFor<Task>(db, "tasks").list({ propertyId: PROPERTY });
    expect(task?.completedAt).toBeUndefined();
    expect(task?.completedBy).toBeUndefined();
  });

  it("refuses a chore belonging to another property", async () => {
    await repositoryFor<Task>(db, "tasks").save({
      ...base(id(60), OTHER_PROPERTY),
      title: "Not yours",
      dueAt: NOW,
    } as Task);

    const result = await tickChore(
      { propertyId: PROPERTY, actorId: SITTER, taskId: id(60), date: NOW, at: NOW, done: true },
      db,
    );

    expect(result).toEqual({ ok: false, reason: "That chore is not on this property." });
  });

  it("refuses an occurrence whose template has gone", async () => {
    const result = await tickChore(
      {
        propertyId: PROPERTY,
        actorId: SITTER,
        templateId: TEMPLATE,
        date: NOW,
        at: NOW,
        done: true,
      },
      db,
    );

    expect(result).toEqual({ ok: false, reason: "That chore is not on this property." });
  });

  it("refuses a template belonging to another property", async () => {
    await saveTemplate({ propertyId: OTHER_PROPERTY });

    const result = await tickChore(
      {
        propertyId: PROPERTY,
        actorId: SITTER,
        templateId: TEMPLATE,
        date: NOW,
        at: NOW,
        done: true,
      },
      db,
    );

    expect(result).toEqual({ ok: false, reason: "That chore is not on this property." });
  });

  it("refuses a day the rule never produced", async () => {
    // Without this the day is whatever the request said it was, and a chore
    // could be written onto a date nothing ever put it on.
    await saveTemplate({ recurrence: "weekly", recurrenceDays: [0] });

    const monday = new Date("2026-06-15T12:00:00Z");
    const result = await tickChore(
      {
        propertyId: PROPERTY,
        actorId: SITTER,
        templateId: TEMPLATE,
        date: monday,
        at: NOW,
        done: true,
      },
      db,
    );

    expect(result).toEqual({ ok: false, reason: "That chore is not on that day's list." });
  });

  it("says so rather than writing a row when asked to un-tick an occurrence", async () => {
    await saveTemplate();
    const result = await tickChore(
      {
        propertyId: PROPERTY,
        actorId: SITTER,
        templateId: TEMPLATE,
        date: NOW,
        at: NOW,
        done: false,
      },
      db,
    );

    expect(result.ok).toBe(false);
    expect(await repositoryFor<Task>(db, "tasks").list({ propertyId: PROPERTY })).toEqual([]);
  });

  it("is a no-op when the chore is already in the state asked for", async () => {
    await saveTemplate();
    const first = await tickChore(
      {
        propertyId: PROPERTY,
        actorId: SITTER,
        templateId: TEMPLATE,
        date: NOW,
        at: NOW,
        done: true,
      },
      db,
    );
    if (!first.ok) throw new Error("setup failed");

    const again = await tickChore(
      {
        propertyId: PROPERTY,
        actorId: SITTER,
        taskId: first.taskId,
        date: NOW,
        at: NOW,
        done: true,
      },
      db,
    );

    expect(again).toEqual({ ok: true, taskId: first.taskId });
  });

  it("keeps the first tick's name and time when a done row is ticked done again", async () => {
    await saveTemplate();
    const first = await tickChore(
      {
        propertyId: PROPERTY,
        actorId: SITTER,
        templateId: TEMPLATE,
        date: NOW,
        at: NOW,
        done: true,
      },
      db,
    );
    if (!first.ok) throw new Error("setup failed");

    await tickChore(
      {
        propertyId: PROPERTY,
        actorId: id(51),
        taskId: first.taskId,
        date: NOW,
        at: new Date(NOW.getTime() + 3_600_000),
        done: true,
      },
      db,
    );

    const [task] = await repositoryFor<Task>(db, "tasks").list({ propertyId: PROPERTY });
    expect(task?.completedBy).toBe(SITTER);
    expect(task?.completedAt?.getTime()).toBe(NOW.getTime());
  });

  it("finds the row a template's day already became, when the same tick arrives twice", async () => {
    // A barn screen sends a tick it kept with no signal until it is answered,
    // so the same one can arrive twice. A second row is a chore shown twice.
    await saveTemplate();
    const tick = {
      propertyId: PROPERTY,
      actorId: SITTER,
      templateId: TEMPLATE,
      date: NOW,
      at: NOW,
      done: true,
    };
    const first = await tickChore(tick, db);
    const again = await tickChore(
      { ...tick, actorId: id(51), at: new Date(NOW.getTime() + 3_600_000) },
      db,
    );

    if (!first.ok) throw new Error("setup failed");
    expect(again).toEqual({ ok: true, taskId: first.taskId });
    const saved = await repositoryFor<Task>(db, "tasks").list({ propertyId: PROPERTY });
    expect(saved).toHaveLength(1);
    // The first tick's name and time stand.
    expect(saved[0]?.completedBy).toBe(SITTER);
    expect(saved[0]?.completedAt?.getTime()).toBe(NOW.getTime());
  });

  it("un-ticks the row a template's day became, asked for by its template", async () => {
    // What a kept tick's Undo sends once the tick itself has gone.
    await saveTemplate();
    const tick = {
      propertyId: PROPERTY,
      actorId: SITTER,
      templateId: TEMPLATE,
      date: NOW,
      at: NOW,
      done: true,
    };
    await tickChore(tick, db);
    const undone = await tickChore(
      { ...tick, at: new Date(NOW.getTime() + 60_000), done: false },
      db,
    );

    expect(undone.ok).toBe(true);
    const saved = await repositoryFor<Task>(db, "tasks").list({ propertyId: PROPERTY });
    expect(saved).toHaveLength(1);
    expect(saved[0]?.completedAt).toBeUndefined();
  });

  it("writes tomorrow's row beside today's, not over it", async () => {
    await saveTemplate();
    const tick = { propertyId: PROPERTY, actorId: SITTER, templateId: TEMPLATE, done: true };
    const tomorrow = new Date(NOW.getTime() + 24 * 3_600_000);
    await tickChore({ ...tick, date: NOW, at: NOW }, db);
    await tickChore({ ...tick, date: tomorrow, at: tomorrow }, db);

    expect(await repositoryFor<Task>(db, "tasks").list({ propertyId: PROPERTY })).toHaveLength(2);
  });
});

describe("ticking a chore on a server in another timezone", () => {
  // Netlify runs in UTC; the farm is in Texas. An evening chore is due at 8 pm
  // on the farm's clock, and must still be an evening chore once ticked.
  const realTz = process.env["TZ"];

  beforeEach(async () => {
    process.env["TZ"] = "UTC";
    await repositoryFor<Property>(db, "properties").save({
      id: PROPERTY,
      propertyId: PROPERTY,
      createdAt: NOW,
      updatedAt: NOW,
      name: "Home place",
      timezone: "America/Chicago",
    } as Property);
  });

  afterAll(() => {
    if (realTz === undefined) delete process.env["TZ"];
    else process.env["TZ"] = realTz;
  });

  it("stores an evening chore's 8 pm deadline on the farm's clock, not the server's", async () => {
    await saveTemplate({ timeOfDay: "evening" });
    const day = zonedNoon("2026-06-15", "America/Chicago"); // what a kiosk sends

    const result = await tickChore(
      {
        propertyId: PROPERTY,
        actorId: SITTER,
        templateId: TEMPLATE,
        date: day,
        at: day,
        done: true,
      },
      db,
    );

    expect(result.ok).toBe(true);
    const [saved] = await repositoryFor<Task>(db, "tasks").list({ propertyId: PROPERTY });
    // The 8 pm deadline, read on the farm's clock. Before the fix it was 8 pm
    // UTC — 3 pm in Texas, which every screen showed as Midday.
    const onFarm = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago",
      hourCycle: "h23",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(saved?.dueAt);
    expect(onFarm).toBe("06/15, 20:00");
  });

  it("finds the evening's row on the farm's calendar when the tick arrives again", async () => {
    // Ticked at 10:30 pm in Texas, already the next day in UTC, then sent
    // again by a barn screen that kept it: one row, not two.
    await saveTemplate({ timeOfDay: "evening" });
    const lateEvening = new Date("2026-06-16T03:30:00Z");
    const tick = {
      propertyId: PROPERTY,
      actorId: SITTER,
      templateId: TEMPLATE,
      date: zonedNoon("2026-06-15", "America/Chicago"),
      at: lateEvening,
      done: true,
    };

    await tickChore(tick, db);
    const again = await tickChore({ ...tick, at: new Date(lateEvening.getTime() + 600_000) }, db);

    expect(again.ok).toBe(true);
    expect(await repositoryFor<Task>(db, "tasks").list({ propertyId: PROPERTY })).toHaveLength(1);
  });

  it("checks the day the rule fires on the farm's calendar", async () => {
    // A Monday-only chore, ticked late on Monday evening in Texas — already
    // Tuesday in UTC. It is still Monday's chore.
    await saveTemplate({ recurrence: "weekly", recurrenceDays: [1] });
    const lateMonday = new Date("2026-06-16T03:30:00Z"); // 10:30 pm CDT, Mon 15 June

    const result = await tickChore(
      {
        propertyId: PROPERTY,
        actorId: SITTER,
        templateId: TEMPLATE,
        date: lateMonday,
        at: lateMonday,
        done: true,
      },
      db,
    );

    expect(result.ok).toBe(true);
  });
});

describe("ticking a feeding trip", () => {
  const FED = id(61);

  const savePlan = (overrides: Partial<FeedingPlan> = {}) =>
    repositoryFor<FeedingPlan>(db, "feedingPlans").save({
      ...base(id(60)),
      name: "Senior ration",
      species: "cattle",
      animalIds: [FED],
      flockIds: [],
      lines: [
        {
          feedTypeId: id(62),
          amount: { amount: 2, unit: "scoop" },
          frequency: "once_daily",
          timeOfDay: "morning",
        },
      ],
      portion: "each",
      active: true,
      ...overrides,
    } as FeedingPlan);

  const KEY = () =>
    feedingChoreId({ place: { kind: "plan", planId: id(60) }, timeOfDay: "morning" }, NOW);

  it("writes the row already complete, carrying the occurrence's own key", async () => {
    // The key is what keeps the occurrence from reappearing beside the row it
    // became, on every device's day sheet.
    await savePlan();
    const result = await tickChore(
      { propertyId: PROPERTY, actorId: SITTER, sourceKey: KEY(), date: NOW, at: NOW, done: true },
      db,
    );

    expect(result.ok).toBe(true);
    const saved = await repositoryFor<Task>(db, "tasks").list({ propertyId: PROPERTY });
    expect(saved).toHaveLength(1);
    expect(saved[0]?.sourceKey).toBe(KEY());
    expect(saved[0]?.title).toBe("Morning feed · Senior ration");
    expect(saved[0]?.animalId).toBe(FED);
    expect(saved[0]?.completedAt).toEqual(NOW);
    expect(saved[0]?.completedBy).toBe(SITTER);
  });

  it("refuses a trip the plans do not produce on that day", async () => {
    // The browser names the occurrence; the farm rebuilds it. A key the plans
    // do not derive is not a chore, however well-formed it looks.
    await savePlan({ active: false });
    const result = await tickChore(
      { propertyId: PROPERTY, actorId: SITTER, sourceKey: KEY(), date: NOW, at: NOW, done: true },
      db,
    );

    expect(result.ok).toBe(false);
    expect(await repositoryFor<Task>(db, "tasks").list({ propertyId: PROPERTY })).toHaveLength(0);
  });

  it("flips the row another screen already wrote, rather than writing a second", async () => {
    await savePlan();
    const first = await tickChore(
      { propertyId: PROPERTY, actorId: SITTER, sourceKey: KEY(), date: NOW, at: NOW, done: true },
      db,
    );
    if (!first.ok) throw new Error("setup failed");

    // A stale screen still holds the occurrence, not the row — un-ticking by
    // key has to land on the row the first tick became. A minute later,
    // because a write at the very same instant loses the per-field merge.
    const later = new Date(NOW.getTime() + 60_000);
    const undone = await tickChore(
      {
        propertyId: PROPERTY,
        actorId: SITTER,
        sourceKey: KEY(),
        date: NOW,
        at: later,
        done: false,
      },
      db,
    );

    expect(undone).toEqual({ ok: true, taskId: first.taskId });
    const saved = await repositoryFor<Task>(db, "tasks").list({ propertyId: PROPERTY });
    expect(saved).toHaveLength(1);
    expect(saved[0]?.completedAt).toBeUndefined();
  });

  it("says so rather than writing a row when asked to un-tick an untouched trip", async () => {
    await savePlan();
    const result = await tickChore(
      { propertyId: PROPERTY, actorId: SITTER, sourceKey: KEY(), date: NOW, at: NOW, done: false },
      db,
    );

    expect(result.ok).toBe(false);
    expect(await repositoryFor<Task>(db, "tasks").list({ propertyId: PROPERTY })).toHaveLength(0);
  });
});
