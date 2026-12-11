import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { DueItem, Ulid } from "@galaxy-farm/core";
import {
  equipment,
  reminderSends,
  semenInventory,
  tankReadings,
  type Database,
} from "@galaxy-farm/infra-db";

import { dueLine } from "../lib/due-list.js";
import { wallClock } from "../lib/farm-time.js";
import { ntfySend, ntfyTopic } from "../lib/ntfy.js";
import { MORNING_HOUR, noticeMessage, reminderNotices, runReminders } from "../lib/reminder-job.js";

/**
 * The reminder job (design requirements 2026-12-10, X-R2): who is told what,
 * when, and only once.
 */

const ZONE = "America/Chicago";
const wall = (instant: Date) => wallClock(instant, ZONE);
/** 9 am on the farm, Dec 11. */
const MORNING = new Date("2026-12-11T15:00:00Z");
/** 3 am on the farm, Dec 11. */
const NIGHT = new Date("2026-12-11T09:00:00Z");

const item = (over: Partial<DueItem> = {}): DueItem => ({
  id: "maintenance_due:maintenanceRules:r1",
  kind: "maintenance_due",
  module: "equipment",
  title: "Loader tractor — engine oil",
  detail: "Every 6 months",
  dueOn: new Date("2026-12-18T18:00:00Z"),
  daysLeft: 7,
  late: false,
  urgent: false,
  remindToday: true,
  audience: ["owner", "breeder"],
  ...over,
});

const alert = (over: Partial<DueItem> = {}): DueItem =>
  item({
    id: "tank_alert:tankReadings:t1",
    kind: "tank_alert",
    module: "cattle",
    title: "Semen tank — frost on the outside. Move the straws",
    detail: "42 straws from 5 sires, in canisters 1 and 2",
    dueOn: new Date("2026-12-10T18:00:00Z"),
    daysLeft: -1,
    late: true,
    urgent: true,
    remindToday: false,
    ...over,
  });

const keys = (notices: ReturnType<typeof reminderNotices>) =>
  notices.flatMap((notice) => notice.entries.map((entry) => entry.key));

describe("who is owed a notice", () => {
  it("sends a dated reminder to each kind of person on its notice day, in the morning", () => {
    const notices = reminderNotices([item()], new Set(), MORNING, wall);

    expect(notices.map((notice) => notice.audience)).toEqual(["owner", "breeder"]);
    expect(keys(notices)).toEqual([
      "owner|maintenance_due:maintenanceRules:r1@2026-12-18|2026-12-11",
      "breeder|maintenance_due:maintenanceRules:r1@2026-12-18|2026-12-11",
    ]);
  });

  it("holds a dated reminder until morning on the farm's clock", () => {
    expect(MORNING_HOUR).toBe(6);
    expect(reminderNotices([item()], new Set(), NIGHT, wall)).toEqual([]);
  });

  it("does not send the same reminder twice in a day", () => {
    const first = reminderNotices([item()], new Set(), MORNING, wall);
    expect(reminderNotices([item()], new Set(keys(first)), MORNING, wall)).toEqual([]);
  });

  it("only tells the people the reminder is for", () => {
    const papers = item({ id: "paper_expiry:equipment:e1:registration", audience: ["owner"] });
    expect(reminderNotices([papers], new Set(), MORNING, wall).map((n) => n.audience)).toEqual([
      "owner",
    ]);
  });

  it("says nothing on a day that is not a notice day", () => {
    expect(reminderNotices([item({ remindToday: false })], new Set(), MORNING, wall)).toEqual([]);
  });

  it("tells once about a reminder that turns up already late", () => {
    const overdue = item({ daysLeft: -3, late: true, remindToday: false });
    const first = reminderNotices([overdue], new Set(), MORNING, wall);
    expect(first).toHaveLength(2);

    // The next morning it is still late, and has been said.
    const nextMorning = new Date("2026-12-12T15:00:00Z");
    expect(reminderNotices([overdue], new Set(keys(first)), nextMorning, wall)).toEqual([]);
  });

  it("tells about the same rule again when it comes due the next time round", () => {
    const first = reminderNotices([item()], new Set(), MORNING, wall);
    const nextCycle = item({ dueOn: new Date("2027-06-18T18:00:00Z"), daysLeft: -2, late: true });

    expect(
      reminderNotices(
        [{ ...nextCycle, remindToday: false }],
        new Set(keys(first)),
        new Date("2027-06-20T15:00:00Z"),
        wall,
      ),
    ).toHaveLength(2);
  });

  it("sends a tank alert at once, whatever the hour", () => {
    const notices = reminderNotices([alert()], new Set(), NIGHT, wall);
    expect(notices.map((notice) => notice.audience)).toEqual(["owner", "breeder"]);
  });

  it("repeats a standing tank alert each morning, and not in between", () => {
    const sent = new Set(keys(reminderNotices([alert()], new Set(), NIGHT, wall)));

    // Later the same day: said already.
    expect(reminderNotices([alert()], sent, MORNING, wall)).toEqual([]);

    // 3 am the next day: known about, and not worth waking anybody twice.
    expect(reminderNotices([alert()], sent, new Date("2026-12-12T09:00:00Z"), wall)).toEqual([]);

    // The next morning: still standing, so it is said again.
    const again = reminderNotices([alert()], sent, new Date("2026-12-12T15:00:00Z"), wall);
    expect(again).toHaveLength(2);
  });
});

describe("what the phone shows", () => {
  const notice = (items: DueItem[], audience: "owner" | "breeder" = "owner") => ({
    audience,
    entries: items.map((one, index) => ({ item: one, key: `k${index}` })),
  });

  it("puts one reminder in the title with its line under it", () => {
    expect(noticeMessage(notice([item()]), "https://farm.example")).toEqual({
      title: "Loader tractor — engine oil",
      body: "In 7 days · Every 6 months",
      tags: ["calendar"],
      click: "https://farm.example/admin",
    });
  });

  it("counts several and lists each on its own line", () => {
    const message = noticeMessage(
      notice([
        item(),
        item({
          id: "x",
          title: "Stock trailer — registration runs out",
          detail: undefined,
          daysLeft: 30,
        }),
      ]),
      undefined,
    );

    expect(message.title).toBe("2 things coming due");
    expect(message.body).toBe(
      "Loader tractor — engine oil: In 7 days · Every 6 months\nStock trailer — registration runs out: In 30 days",
    );
    expect(message.click).toBeUndefined();
  });

  it("leads with a tank alert and rings through", () => {
    const message = noticeMessage(notice([item(), alert()]), undefined);

    expect(message.title).toBe("Semen tank — frost on the outside. Move the straws");
    expect(message.urgent).toBe(true);
    expect(message.tags).toEqual(["warning"]);
    expect(message.body).toContain("42 straws from 5 sires");
  });

  it("gives only the owner a link, because the breeder's is his own", () => {
    expect(
      noticeMessage(notice([item()], "breeder"), "https://farm.example").click,
    ).toBeUndefined();
  });

  it("says when a row is late, and leaves the date off an alert", () => {
    expect(dueLine(item({ daysLeft: -3, late: true }))).toBe("3 days late · Every 6 months");
    expect(dueLine(item({ daysLeft: 0, detail: undefined }))).toBe("Today");
    // A tank that has never been read is dated from its straws: no count of days.
    expect(
      dueLine(
        item({
          kind: "tank_check",
          daysLeft: -113,
          late: true,
          detail: "No reading on record",
          source: { entity: "semenInventory", id: "01KDVDNA00BYJ6TD1N9XG4RCZK" as never },
        }),
      ),
    ).toBe("No reading on record");
    expect(dueLine(alert())).toBe("42 straws from 5 sires, in canisters 1 and 2");
  });
});

describe("the ntfy topics", () => {
  it("has one per kind of person, and refuses a topic that is not a plain name", () => {
    const env = { OWNER_NTFY_TOPIC: "owner-topic-1", BREEDER_NTFY_TOPIC: "../admin" };

    expect(ntfyTopic("owner", env)).toBe("owner-topic-1");
    expect(ntfyTopic("breeder", env)).toBeUndefined();
    expect(ntfyTopic("owner", {})).toBeUndefined();
  });

  it("posts the message as JSON, so a title can carry a dash", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("", { status: 200 }));

    const ok = await ntfySend(
      "owner-topic-1",
      { title: "Semen tank — frost", body: "Move the straws", urgent: true, tags: ["warning"] },
      fetcher,
    );

    expect(ok).toBe(true);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe("https://ntfy.sh");
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      topic: "owner-topic-1",
      title: "Semen tank — frost",
      message: "Move the straws",
      tags: ["warning"],
      priority: 5,
    });
  });

  it("reports a failure and never throws", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(
      await ntfySend(
        "t",
        { title: "a", body: "b" },
        vi.fn().mockRejectedValue(new Error("offline")),
      ),
    ).toBe(false);
    expect(
      await ntfySend(
        "t",
        { title: "a", body: "b" },
        vi.fn().mockResolvedValue(new Response("", { status: 500 })),
      ),
    ).toBe(false);

    log.mockRestore();
  });
});

describe("one run of the job", () => {
  const MIGRATIONS_DIR = join(process.cwd(), "packages/infrastructure/db/migrations");
  const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
  const farm = { id: PROPERTY, timeZone: ZONE, watchSettings: undefined };
  const TOPICS = { OWNER_NTFY_TOPIC: "owner-topic-1", BREEDER_NTFY_TOPIC: "breeder-topic-1" };
  const base = { propertyId: PROPERTY, createdAt: MORNING, updatedAt: MORNING };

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

  beforeEach(async () => {
    await client.exec("truncate table reminder_sends");
    await client.exec("truncate table equipment");
    await client.exec("truncate table semen_inventory");
    await client.exec("truncate table tank_readings");

    // A trailer whose registration runs out in 30 days: a notice day, owner only.
    await db.insert(equipment).values({
      ...base,
      id: "01ARZ3NDEKTSV4RRFFQ69G5FE1",
      name: "Stock trailer",
      category: "trailer",
      status: "in_service",
      registrationExpiresOn: new Date("2027-01-10T18:00:00Z"),
    } as never);
    // Straws in a tank that frosted over yesterday: an alert, to both.
    await db.insert(semenInventory).values({
      ...base,
      id: "01ARZ3NDEKTSV4RRFFQ69G5FS1",
      sireName: "Ridgeline",
      strawsOnHand: 12,
      canister: "2",
    } as never);
    await db.insert(tankReadings).values({
      ...base,
      id: "01ARZ3NDEKTSV4RRFFQ69G5FT1",
      readOn: new Date("2026-12-10T18:00:00Z"),
      inches: 7,
      frost: true,
      source: "hand",
    } as never);
  });

  const posts = (fetcher: ReturnType<typeof vi.fn>) =>
    fetcher.mock.calls.map(
      ([, init]) => JSON.parse((init as RequestInit).body as string) as Record<string, unknown>,
    );

  it("sends each kind of person their notices once, and remembers them", async () => {
    const fetcher = vi.fn().mockImplementation(() => Promise.resolve(new Response("")));

    const run = await runReminders(db, farm, MORNING, TOPICS, fetcher);

    expect(run.due).toBe(2);
    expect(run.sent).toEqual({ owner: 2, breeder: 1 });
    expect(run.notes).toEqual([]);

    const [owner, breeder] = posts(fetcher);
    expect(owner).toMatchObject({
      topic: "owner-topic-1",
      title: "Semen tank — frost on the outside. Move the straws",
      priority: 5,
    });
    expect(owner?.["message"]).toContain("Stock trailer — registration runs out: In 30 days");
    expect(owner?.["message"]).toContain("12 straws from 1 sire, in canister 2");
    expect(breeder).toMatchObject({ topic: "breeder-topic-1", priority: 5 });
    expect(breeder?.["message"]).not.toContain("Stock trailer");

    // The hour after: nothing new to say.
    const again = await runReminders(
      db,
      farm,
      new Date(MORNING.getTime() + 3_600_000),
      TOPICS,
      fetcher,
    );
    expect(again.sent).toEqual({});
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("tries again next run when ntfy does not take a notice", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const down = vi
      .fn()
      .mockImplementation(() => Promise.resolve(new Response("", { status: 503 })));

    const failed = await runReminders(db, farm, MORNING, TOPICS, down);
    expect(failed.sent).toEqual({});
    expect(failed.notes).toHaveLength(2);
    expect(await db.select().from(reminderSends)).toEqual([]);

    const up = vi.fn().mockImplementation(() => Promise.resolve(new Response("")));
    const retried = await runReminders(db, farm, MORNING, TOPICS, up);
    expect(retried.sent).toEqual({ owner: 2, breeder: 1 });
    log.mockRestore();
  });

  it("holds a notice, unsent and unrecorded, while its topic is not set", async () => {
    const fetcher = vi.fn().mockImplementation(() => Promise.resolve(new Response("")));

    const run = await runReminders(
      db,
      farm,
      MORNING,
      { OWNER_NTFY_TOPIC: "owner-topic-1" },
      fetcher,
    );

    expect(run.sent).toEqual({ owner: 2 });
    expect(run.notes).toEqual(["No ntfy topic is set for the breeder"]);
    expect(fetcher).toHaveBeenCalledOnce();

    // Once his topic is set, the alert reaches him.
    const later = await runReminders(db, farm, MORNING, TOPICS, fetcher);
    expect(later.sent).toEqual({ breeder: 1 });
  });

  it("forgets a notice after it could no longer matter", async () => {
    await db.insert(reminderSends).values({
      propertyId: PROPERTY,
      key: "owner|old@2025-01-01|2025-01-01",
      sentAt: new Date("2025-01-01T15:00:00Z"),
    });

    await runReminders(db, farm, MORNING, {}, vi.fn());

    expect(await db.select().from(reminderSends)).toEqual([]);
  });
});
