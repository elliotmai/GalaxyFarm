import { describe, expect, it, vi } from "vitest";

import {
  fixedClock,
  PURGES_ENTITY,
  SyncServerError,
  type BaseRecord,
  type Ulid,
} from "@galaxy-farm/core";
import { InMemoryRepository } from "@galaxy-farm/core/testing";

import { InMemoryOutbox } from "../src/outbox.js";
import { SyncEngine } from "../src/engine.js";
import type { Patch, PullPage, PushResult, SyncTransport } from "@galaxy-farm/core";

/**
 * The reconciliation loop, driven against a transport that fails, delays, and
 * reorders — because this code only ever misbehaves on a bad connection in a
 * metal barn, and that is not somewhere you can debug comfortably.
 */

interface Cow extends BaseRecord {
  readonly name: string;
}

const propertyId = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const at = new Date("2026-06-01T10:00:00Z");

let idCounter = 0;
const ids = {
  next: (): Ulid => `01ARZ3NDEKTSV4RRFFQ69G5F${String(idCounter++).padStart(2, "0")}` as Ulid,
};

const cow = (id: string, overrides: Partial<Cow> = {}): Cow => ({
  id: id as Ulid,
  propertyId,
  createdAt: at,
  updatedAt: at,
  name: "Dolly",
  ...overrides,
});

const patch = (recordId: string): Patch => ({
  entity: "Animal",
  recordId: recordId as Ulid,
  changes: [{ field: "name", value: "Dolly", at, deviceId: "barn" }],
});

function harness(transport: Partial<SyncTransport<Cow>> = {}, clockAt: Date = at) {
  const outbox = new InMemoryOutbox();
  const repository = new InMemoryRepository<Cow>(["name"]);
  const pushed: (readonly unknown[])[] = [];

  const fullTransport: SyncTransport<Cow> = {
    push: async (entries) => {
      pushed.push(entries);
      return { accepted: entries.map((e) => e.id), rejected: [], audit: [] } satisfies PushResult;
    },
    pull: async () => [],
    ...transport,
  };

  const engine = new SyncEngine<Cow>({
    outbox,
    transport: fullTransport,
    repositories: new Map([["Animal", repository]]),
    clock: fixedClock(clockAt),
    ids,
    deviceId: "barn",
  });

  return { engine, outbox, repository, pushed };
}

describe("enqueue", () => {
  it("queues a mutation without needing a connection", async () => {
    const { engine, outbox } = harness();

    await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FR1"));

    expect(await outbox.size()).toBe(1);
  });

  it("stamps the entry with the device and the queue time", async () => {
    const { engine } = harness();

    const entry = await engine.enqueue("create", patch("01ARZ3NDEKTSV4RRFFQ69G5FR1"));

    expect(entry.deviceId).toBe("barn");
    expect(entry.queuedAt).toEqual(at);
    expect(entry.attempts).toBe(0);
  });
});

describe("push", () => {
  it("drains the outbox when the server accepts", async () => {
    const { engine, outbox } = harness();
    await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FR1"));

    const result = await engine.push();

    expect(result.pushed).toBe(1);
    expect(await outbox.size()).toBe(0);
  });

  it("keeps everything when the server is unreachable", async () => {
    // The durability property. A failed push must lose nothing, or work done
    // in the barn disappears the moment someone drives out of signal.
    const { engine, outbox } = harness({
      push: async () => {
        throw new Error("network unreachable");
      },
    });
    await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FR1"));

    const result = await engine.push();

    expect(result.offline).toBe(true);
    expect(result.pushed).toBe(0);
    expect(await outbox.size()).toBe(1);
  });

  it("records why an entry did not go without counting it against the entry", async () => {
    // The distinction that matters. A server that could not be reached is not
    // a verdict on what somebody typed — counting it as one is how a whole
    // outbox retired itself eight minutes into an outage and then sat there
    // showing "12 to send" forever.
    const { engine, outbox } = harness({
      push: async () => {
        throw new Error("network unreachable");
      },
    });
    await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FR1"));
    await engine.push();

    const [entry] = await outbox.pending();
    expect(entry?.lastError).toBe("network unreachable");
    expect(entry?.attempts).toBe(0);
  });

  it("never retires an entry no matter how long the server is down", async () => {
    // Eight failed syncs used to be enough to set an entry aside permanently.
    const { engine, outbox } = harness({
      push: async () => {
        throw new Error("still down");
      },
    });
    await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FR2"));

    for (let round = 0; round < 20; round += 1) await engine.push();

    expect(await outbox.stuck()).toEqual([]);
  });

  it("counts an attempt only when the server rejected that entry", async () => {
    const { engine, outbox } = harness({
      push: async (entries) => ({
        accepted: [],
        rejected: entries.map((entry) => ({ id: entry.id, reason: "validation failed" })),
        audit: [],
      }),
    });
    await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FR3"));
    await engine.push();

    const [entry] = await outbox.pending();
    expect(entry?.attempts).toBe(1);
  });

  it("does not let retired entries hide the fresh ones behind them", async () => {
    // Head-of-line blocking, which is what actually stopped anything sending:
    // the oldest N were taken and *then* filtered, so a few retired entries at
    // the front of the queue made every later edit invisible to push.
    const outbox = new InMemoryOutbox();
    const sent: string[][] = [];
    const engine = new SyncEngine<Cow>({
      outbox,
      transport: {
        push: async (entries) => {
          sent.push(entries.map((entry) => entry.id));
          return { accepted: entries.map((entry) => entry.id), rejected: [], audit: [] };
        },
        pull: async () => [],
      },
      repositories: new Map(),
      clock: fixedClock(at),
      ids,
      deviceId: "barn",
      batchSize: 2,
    });

    const retired = await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FS7"));
    for (let round = 0; round < 8; round += 1) await outbox.fail(retired.id, "rejected");
    const fresh = await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FS8"));

    await engine.push();

    expect(sent[0]).toEqual([fresh.id]);
  });

  it("puts retired entries back when asked, and says how many", async () => {
    const { engine, outbox } = harness();
    const entry = await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FS9"));
    for (let round = 0; round < 8; round += 1) await outbox.fail(entry.id, "rejected");

    expect(await engine.stuckCount()).toBe(1);
    expect(await engine.retryStuck()).toBe(1);
    expect(await engine.stuckCount()).toBe(0);
  });

  it("keeps a rejected entry but drops an accepted one from the same batch", async () => {
    const { engine, outbox } = harness({
      push: async (entries) => ({
        accepted: [entries[0]!.id],
        rejected: [{ id: entries[1]!.id, reason: "validation failed" }],
        audit: [],
      }),
    });
    await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FR1"));
    await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FR2"));

    const result = await engine.push();

    expect(result.pushed).toBe(1);
    expect(result.rejected).toBe(1);
    expect(await outbox.size()).toBe(1);
  });

  it("does nothing when the outbox is empty, rather than calling the server", async () => {
    const { engine, pushed } = harness();

    const result = await engine.push();

    expect(result.pushed).toBe(0);
    expect(pushed).toHaveLength(0);
  });

  it("holds a failed entry until its backoff elapses", async () => {
    const outbox = new InMemoryOutbox();
    const push = vi.fn(async () => {
      throw new Error("down");
    });
    const engine = new SyncEngine<Cow>({
      outbox,
      transport: { push, pull: async () => [] },
      repositories: new Map(),
      clock: fixedClock(at),
      ids,
      deviceId: "barn",
    });

    await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FR1"));
    await engine.push();
    // The clock is fixed, so no time has passed and the entry is still cooling.
    await engine.push();

    expect(push).toHaveBeenCalledOnce();
  });

  it("surfaces the server's conflict resolutions", async () => {
    const auditEntry = {
      entity: "Animal",
      recordId: "01ARZ3NDEKTSV4RRFFQ69G5FR1" as Ulid,
      field: "name",
      winner: { value: "Dolly II", at, deviceId: "house" },
      loser: { value: "Dolly", at, deviceId: "barn" },
      resolvedAt: at,
    };
    const { engine } = harness({
      push: async (entries) => ({
        accepted: entries.map((e) => e.id),
        rejected: [],
        audit: [auditEntry],
      }),
    });
    await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FR1"));

    const result = await engine.push();

    expect(result.audit).toEqual([auditEntry]);
  });
});

describe("pull", () => {
  const page = (records: Cow[], hasMore = false): PullPage<Cow>[] => [
    { entity: "Animal", records, hasMore },
  ];

  it("writes pulled records into the local store", async () => {
    const { engine, repository } = harness({
      pull: async () => page([cow("01ARZ3NDEKTSV4RRFFQ69G5FR1")]),
    });

    const result = await engine.pull();

    expect(result.pulled).toBe(1);
    expect(await repository.count({ propertyId })).toBe(1);
  });

  it("reports the cursors after every round, so a pull cut short resumes", async () => {
    let round = 0;
    const seen: string[] = [];
    const outbox = new InMemoryOutbox();
    const engine = new SyncEngine<Cow>({
      outbox,
      transport: {
        push: async () => ({ accepted: [], rejected: [], audit: [] }),
        pull: async () => {
          round += 1;
          if (round > 3) throw new Error("app put away");
          return page(
            [
              cow(`01ARZ3NDEKTSV4RRFFQ69G5FR${round}`, {
                updatedAt: new Date(at.getTime() + round),
              }),
            ],
            true,
          );
        },
      },
      repositories: new Map([["Animal", new InMemoryRepository<Cow>(["name"])]]),
      clock: fixedClock(at),
      ids,
      deviceId: "barn",
      onCursors: (cursors) => seen.push(cursors["Animal"]?.lastId ?? ""),
    });

    await engine.pull();

    expect(seen).toEqual([
      "01ARZ3NDEKTSV4RRFFQ69G5FR1",
      "01ARZ3NDEKTSV4RRFFQ69G5FR2",
      "01ARZ3NDEKTSV4RRFFQ69G5FR3",
    ]);
  });

  it("keeps an edit made while the pull was in flight", async () => {
    // A field cleared here after the last push must not be put back by the
    // server's older copy arriving a moment later — it is still in the
    // outbox, and the server's word on every other field still stands.
    const id = "01ARZ3NDEKTSV4RRFFQ69G5FR1";
    const { engine, repository } = harness({
      pull: async () => page([cow(id, { name: "Dolly", tag: "A1" } as Partial<Cow>)]),
    });
    await engine.enqueue("update", {
      entity: "Animal",
      recordId: id as Ulid,
      changes: [{ field: "name", value: "Dolly II", at, deviceId: "barn" }],
    });

    await engine.pull();

    const saved = (await repository.findById(id as Ulid)) as Cow & { tag?: string };
    expect(saved.name).toBe("Dolly II");
    expect(saved.tag).toBe("A1");
  });

  it("lets the server's copy stand once nothing is waiting to go", async () => {
    const id = "01ARZ3NDEKTSV4RRFFQ69G5FR1";
    const { engine, repository } = harness({
      pull: async () => page([cow(id, { name: "Dolly" })]),
    });
    await repository.save(cow(id, { name: "Old name" }));

    await engine.pull();

    expect((await repository.findById(id as Ulid))?.name).toBe("Dolly");
  });

  it("advances the cursor past what it received", async () => {
    const { engine } = harness({
      pull: async () =>
        page([cow("01ARZ3NDEKTSV4RRFFQ69G5FR1", { updatedAt: new Date("2026-06-02T00:00:00Z") })]),
    });

    await engine.pull();

    expect(engine.cursorForEntity("Animal")?.updatedAt).toEqual(new Date("2026-06-02T00:00:00Z"));
  });

  it("applies a tombstone rather than deleting locally", async () => {
    // A deletion travels as a record. Deleting the local row instead would
    // leave nothing to replicate, and the record would come back on the next
    // pull from a device that never saw the deletion.
    const { engine, repository } = harness({
      pull: async () =>
        page([
          cow("01ARZ3NDEKTSV4RRFFQ69G5FR1", {
            deletedAt: at,
            deletedBy: propertyId,
          }),
        ]),
    });

    await engine.pull();

    expect(await repository.count({ propertyId })).toBe(0);
    expect(await repository.count({ propertyId, includeDeleted: true })).toBe(1);
  });

  it("does not resurrect a record deleted elsewhere", async () => {
    const { engine, repository } = harness({
      pull: async () =>
        page([cow("01ARZ3NDEKTSV4RRFFQ69G5FR1", { deletedAt: at, deletedBy: propertyId })]),
    });
    await repository.save(cow("01ARZ3NDEKTSV4RRFFQ69G5FR1"));

    await engine.pull();

    expect(await repository.count({ propertyId })).toBe(0);
  });

  it("survives an unreachable server without losing its cursor", async () => {
    const { engine } = harness({
      pull: async () => {
        throw new Error("down");
      },
    });

    const result = await engine.pull();

    expect(result.offline).toBe(true);
    expect(engine.cursorForEntity("Animal")).toBeUndefined();
  });

  it("ignores a page for an entity it has no store for", async () => {
    const { engine } = harness({
      pull: async () => [
        { entity: "Unknown", records: [cow("01ARZ3NDEKTSV4RRFFQ69G5FR1")], hasMore: false },
      ],
    });

    expect((await engine.pull()).pulled).toBe(0);
  });

  it("keeps pulling while the server says there is more", async () => {
    // A device that has been off for a week is the one furthest behind, and
    // stopping after one page would leave it that way.
    const cows = [
      cow("01ARZ3NDEKTSV4RRFFQ69G5FR1", { updatedAt: new Date("2026-06-01T00:00:01Z") }),
      cow("01ARZ3NDEKTSV4RRFFQ69G5FR2", { updatedAt: new Date("2026-06-01T00:00:02Z") }),
      cow("01ARZ3NDEKTSV4RRFFQ69G5FR3", { updatedAt: new Date("2026-06-01T00:00:03Z") }),
    ];
    let round = 0;
    const { engine, repository } = harness({
      pull: async () => {
        const record = cows[round];
        round += 1;
        return record === undefined ? page([]) : page([record], round < cows.length);
      },
    });

    const result = await engine.pull();

    expect(result.pulled).toBe(3);
    expect(result.more).toBeUndefined();
    expect(await repository.count({ propertyId })).toBe(3);
  });

  it("says so when the rounds run out with more still waiting", async () => {
    // A screen paired a minute ago must not read half a farm as the whole of it.
    const digits = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
    let round = 0;
    const { engine } = harness({
      pull: async () => {
        round += 1;
        const id = `01ARZ3NDEKTSV4RRFFQ69G5F${digits[Math.floor(round / 32)]}${digits[round % 32]}`;
        return page([cow(id, { updatedAt: new Date(Date.UTC(2026, 5, 1, 0, 0, round)) })], true);
      },
    });

    const result = await engine.pull();

    expect(result.more).toBe(true);
  });

  it("stops when a round says there is more but sends nothing", async () => {
    // A server that always claims more would otherwise spin this loop until
    // the round ceiling, on every single sync.
    let calls = 0;
    const { engine } = harness({
      pull: async () => {
        calls += 1;
        return page([], true);
      },
    });

    await engine.pull();

    expect(calls).toBe(1);
  });

  it("asks again only for the tables that have more to come", async () => {
    // A new device's long table took minutes when every page of it waited on
    // every finished table as well.
    const asked: (readonly string[])[] = [];
    const long = [
      cow("01ARZ3NDEKTSV4RRFFQ69G5FR1", { updatedAt: new Date("2026-06-01T00:00:01Z") }),
      cow("01ARZ3NDEKTSV4RRFFQ69G5FR2", { updatedAt: new Date("2026-06-01T00:00:02Z") }),
    ];
    const engine = new SyncEngine<Cow>({
      outbox: new InMemoryOutbox(),
      transport: {
        push: async () => ({ accepted: [], rejected: [], audit: [] }),
        pull: async (_cursors, entities) => {
          asked.push(entities);
          const record = long[asked.length - 1];
          return [
            ...(entities.includes("Pen")
              ? [{ entity: "Pen", records: [cow("01ARZ3NDEKTSV4RRFFQ69G5FR9")], hasMore: false }]
              : []),
            {
              entity: "Animal",
              records: record === undefined ? [] : [record],
              hasMore: asked.length < long.length,
            },
          ];
        },
      },
      repositories: new Map([
        ["Animal", new InMemoryRepository<Cow>(["name"])],
        ["Pen", new InMemoryRepository<Cow>(["name"])],
      ]),
      clock: fixedClock(at),
      ids,
      deviceId: "barn",
    });

    const result = await engine.pull();

    expect(asked).toEqual([["Animal", "Pen", PURGES_ENTITY], ["Animal"]]);
    expect(result.pulled).toBe(3);
    expect(result.more).toBeUndefined();
  });

  it("keeps what earlier rounds wrote when the connection drops mid-catch-up", async () => {
    let round = 0;
    const { engine, repository } = harness({
      pull: async () => {
        round += 1;
        if (round > 1) throw new Error("down");
        return page([cow("01ARZ3NDEKTSV4RRFFQ69G5FR1")], true);
      },
    });

    const result = await engine.pull();

    expect(result).toEqual({ pulled: 1, offline: true });
    expect(await repository.count({ propertyId })).toBe(1);
    // The cursor moved with the page, so the next sync resumes from there
    // rather than replaying everything the device already holds.
    expect(engine.cursorForEntity("Animal")).toBeDefined();
  });

  it("restores cursors after a restart so it does not start from scratch", async () => {
    const { engine } = harness();
    engine.restoreCursors({
      Animal: { entity: "Animal", updatedAt: at, lastId: "01ARZ3NDEKTSV4RRFFQ69G5FR1" },
    });

    expect(engine.cursorForEntity("Animal")?.lastId).toBe("01ARZ3NDEKTSV4RRFFQ69G5FR1");
  });
});

describe("sync", () => {
  it("pushes before pulling", async () => {
    // Sending local work first means the server has already seen it when the
    // pull response is built, so a device does not immediately receive a stale
    // version of the row it just changed.
    const order: string[] = [];
    const { engine } = harness({
      push: async (entries) => {
        order.push("push");
        return { accepted: entries.map((e) => e.id), rejected: [], audit: [] };
      },
      pull: async () => {
        order.push("pull");
        return [];
      },
    });
    await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FR1"));

    await engine.sync();

    expect(order).toEqual(["push", "pull"]);
  });

  it("reports offline if either half could not reach the server", async () => {
    const { engine } = harness({
      pull: async () => {
        throw new Error("down");
      },
    });

    expect((await engine.sync()).offline).toBe(true);
  });

  it("reports what it moved in both directions", async () => {
    const { engine } = harness({
      pull: async () => [
        { entity: "Animal", records: [cow("01ARZ3NDEKTSV4RRFFQ69G5FR1")], hasMore: false },
      ],
    });
    await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FR2"));

    const outcome = await engine.sync();

    expect(outcome.pushed).toBe(1);
    expect(outcome.pulled).toBe(1);
    expect(outcome.offline).toBe(false);
  });

  it("a write made offline still reaches the server once signal returns", async () => {
    // The end-to-end property the whole design exists for: log a treatment in
    // the barn with no bars, drive back to the house, and it lands.
    let online = false;
    let nowMs = at.getTime();
    const outbox = new InMemoryOutbox();
    const engine = new SyncEngine<Cow>({
      outbox,
      transport: {
        push: async (entries) => {
          if (!online) throw new Error("no signal");
          return { accepted: entries.map((e) => e.id), rejected: [], audit: [] };
        },
        pull: async () => [],
      },
      repositories: new Map(),
      clock: { now: () => new Date(nowMs) },
      ids,
      deviceId: "barn",
    });

    await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FR1"));
    await engine.sync();
    expect(await engine.pendingCount()).toBe(1);

    online = true;

    // Retrying in the same instant is correctly refused — the entry is still
    // inside its backoff window, which is what stops a flaky connection
    // becoming a hot loop.
    await engine.sync();
    expect(await engine.pendingCount()).toBe(1);

    nowMs += 2_000;
    await engine.sync();

    expect(await engine.pendingCount()).toBe(0);
  });
});

describe("a server that answers and refuses", () => {
  /**
   * Written after a deploy went out ahead of its migrations. Both a missing
   * signal and a 500 keep the outbox — nothing is lost either way — but only
   * one of them is a fault somebody has to go and fix, and reporting the
   * second as "offline" hid a broken deploy behind a state everybody ignores.
   */
  const refusing = (error: unknown): Partial<SyncTransport<Cow>> => ({
    push: async () => {
      throw error;
    },
    pull: async () => {
      throw error;
    },
  });

  it("reports a refusal as a problem rather than as offline", async () => {
    const { engine } = harness(refusing(new SyncServerError(500, "boom")));
    await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FS1"));

    const outcome = await engine.sync();

    expect(outcome.offline).toBe(false);
    expect(outcome.problem).toBe("boom");
  });

  it("carries the server's explanation, which is the actionable part", async () => {
    const { engine } = harness(
      refusing(new SyncServerError(503, "Run `pnpm db:migrate` against it.", "schema-drift")),
    );
    await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FS2"));

    expect((await engine.sync()).problem).toMatch(/pnpm db:migrate/);
  });

  it("still keeps the work queued", async () => {
    // The outbox promise does not weaken because the failure is nameable.
    const { engine, outbox } = harness(refusing(new SyncServerError(503, "behind")));
    await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FS3"));

    await engine.sync();

    expect(await outbox.size()).toBe(1);
  });

  it("keeps calling an unreachable server offline", async () => {
    // A TypeError is what `fetch` throws with no signal, and that is the state
    // a barn is in half the time. It must stay calm.
    const { engine } = harness(refusing(new TypeError("Failed to fetch")));
    await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FS4"));

    const outcome = await engine.sync();

    expect(outcome.offline).toBe(true);
    expect(outcome.problem).toBeUndefined();
  });
});

describe("push batch size (audit J9)", () => {
  function sizing(slow: () => boolean, fail: () => boolean = () => false) {
    let now = at.getTime();
    const engine = new SyncEngine<Cow>({
      outbox: new InMemoryOutbox(),
      transport: {
        push: async (entries) => {
          if (fail()) throw new Error("no signal");
          if (slow()) now += 15_000;
          return { accepted: entries.map((entry) => entry.id), rejected: [], audit: [] };
        },
        pull: async () => [],
      },
      repositories: new Map(),
      clock: { now: () => new Date(now) },
      ids,
      deviceId: "barn",
    });
    return { engine, later: () => (now += 60 * 60_000) };
  }

  it("halves after a slow push, down to five, and doubles back after quick ones", async () => {
    let slow = true;
    const { engine, later } = sizing(() => slow);
    expect(engine.nextBatchSize()).toBe(50);
    for (const expected of [25, 12, 6, 5, 5]) {
      await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FT1"));
      await engine.push();
      later();
      expect(engine.nextBatchSize()).toBe(expected);
    }
    slow = false;
    for (const expected of [10, 20, 40, 50]) {
      await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FT2"));
      await engine.push();
      later();
      expect(engine.nextBatchSize()).toBe(expected);
    }
  });

  it("halves after a push that never arrived", async () => {
    const { engine } = sizing(
      () => false,
      () => true,
    );
    await engine.enqueue("update", patch("01ARZ3NDEKTSV4RRFFQ69G5FT3"));
    await engine.push();
    expect(engine.nextBatchSize()).toBe(25);
  });
});

describe("deleted for good on another device", () => {
  it("drops the record here when the pull carries its purge note, and asks for the notes", async () => {
    const asked: string[][] = [];
    const { engine, repository } = harness({
      pull: async (_cursors, entities) => {
        asked.push([...entities]);
        return asked.length > 1
          ? []
          : [
              {
                entity: PURGES_ENTITY,
                records: [
                  {
                    id: "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid,
                    propertyId,
                    createdAt: at,
                    updatedAt: at,
                    entity: "Animal",
                    recordId: "01ARZ3NDEKTSV4RRFFQ69G5FU2" as Ulid,
                  },
                ] as unknown as Cow[],
                hasMore: false,
              },
            ];
      },
    });
    await repository.save(cow("01ARZ3NDEKTSV4RRFFQ69G5FU2"));

    await engine.pull();

    expect(asked[0]).toContain(PURGES_ENTITY);
    expect(await repository.findById("01ARZ3NDEKTSV4RRFFQ69G5FU2" as Ulid)).toBeUndefined();
    expect(engine.cursorState()[PURGES_ENTITY]).toBeDefined();
  });

  it("queues a purge with the record and no changes", async () => {
    const { engine, outbox } = harness();
    await engine.enqueue("purge", {
      entity: "Animal",
      recordId: "01ARZ3NDEKTSV4RRFFQ69G5FU3" as Ulid,
      changes: [],
    });
    const [queued] = await outbox.pending();
    expect(queued).toMatchObject({
      operation: "purge",
      patch: { recordId: "01ARZ3NDEKTSV4RRFFQ69G5FU3", changes: [] },
    });
  });
});
