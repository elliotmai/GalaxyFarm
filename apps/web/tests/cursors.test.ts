import { describe, expect, it } from "vitest";

import {
  CURSOR_REVISION,
  loadCaughtUp,
  loadCursors,
  saveCaughtUp,
  saveCursors,
  verifyCursors,
  verifyCursorsWithRetry,
} from "../lib/local/cursors.js";

/**
 * Cursors across restarts (spec §4.2).
 *
 * Without them a device re-pulls the whole farm every time the tab is closed.
 * Correct and wasteful on a laptop; on a phone with one bar in a barn it is
 * the difference between a sync that finishes and one that does not.
 */

/**
 * Storage on a device that has already read its copy through this build.
 *
 * The revision is stamped, because a mismatch is a deliberate one-off re-pull
 * (see `CURSOR_REVISION`) and every test below is about the ordinary case.
 */
function fakeStorage(initial: Record<string, string> = {}): Storage {
  return rawStorage({ "galaxy-farm:cursors:revision": CURSOR_REVISION, ...initial });
}

function rawStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
    clear: () => data.clear(),
    key: (index) => [...data.keys()][index] ?? null,
    get length() {
      return data.size;
    },
  } as Storage;
}

const CURSORS = {
  animals: {
    entity: "animals",
    updatedAt: new Date("2026-11-15T08:00:00.000Z"),
    lastId: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
  },
};

describe("cursors", () => {
  it("round-trips through storage with real Dates", () => {
    const storage = fakeStorage();
    saveCursors(CURSORS, storage);

    const loaded = loadCursors(storage);

    expect(loaded["animals"]?.updatedAt).toBeInstanceOf(Date);
    expect(loaded["animals"]?.updatedAt.getTime()).toBe(CURSORS.animals.updatedAt.getTime());
    expect(loaded["animals"]?.lastId).toBe(CURSORS.animals.lastId);
  });

  it("starts from scratch when there is nothing stored", () => {
    expect(loadCursors(fakeStorage())).toEqual({});
  });

  it("starts from scratch rather than crashing on corrupt storage", () => {
    // The cost of a bad value is one full pull. The cost of throwing here is
    // an app that will not open.
    expect(loadCursors(fakeStorage({ "galaxy-farm:cursors": "{not json" }))).toEqual({});
  });

  it("drops a cursor whose timestamp cannot be read", () => {
    // An Invalid Date compares false against everything, so the entity would
    // pull nothing forever and nothing would say why. Dropping it costs one
    // re-pull, which is recoverable.
    const storage = fakeStorage({
      "galaxy-farm:cursors": JSON.stringify({
        animals: { updatedAt: "whenever", lastId: "x" },
        zones: { updatedAt: "2026-11-15T08:00:00.000Z", lastId: "y" },
      }),
    });

    const loaded = loadCursors(storage);

    expect(loaded["animals"]).toBeUndefined();
    expect(loaded["zones"]).toBeDefined();
  });

  it("takes the entity name from the key rather than the body", () => {
    const storage = fakeStorage({
      "galaxy-farm:cursors": JSON.stringify({
        animals: { entity: "zones", updatedAt: "2026-11-15T08:00:00.000Z", lastId: "x" },
      }),
    });

    expect(loadCursors(storage)["animals"]?.entity).toBe("animals");
  });

  it("survives a full quota without failing the sync that just succeeded", () => {
    const storage = {
      ...fakeStorage(),
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    } as Storage;

    expect(() => saveCursors(CURSORS, storage)).not.toThrow();
  });

  it("copes with no storage at all", () => {
    // Server render, or a browser with storage disabled.
    expect(loadCursors(undefined)).toEqual({});
    expect(() => saveCursors(CURSORS, undefined)).not.toThrow();
  });
});

describe("the cursor revision", () => {
  it("throws away cursors written by an older build, once", () => {
    // What makes a fixed pull able to fix anything. A record already on the
    // device is never sent again — nothing about it changed — so a device
    // holding the wrong shape would hold it forever.
    const storage = rawStorage({
      "galaxy-farm:cursors": JSON.stringify({
        animals: { updatedAt: "2026-11-15T08:00:00.000Z", lastId: "x" },
      }),
    });

    expect(loadCursors(storage)).toEqual({});
    expect(storage.getItem("galaxy-farm:cursors")).toBeNull();
    expect(storage.getItem("galaxy-farm:cursors:revision")).toBe(CURSOR_REVISION);

    // And not again: the second open pulls from where the first left off.
    saveCursors(CURSORS, storage);
    expect(loadCursors(storage)["animals"]?.lastId).toBe(CURSORS.animals.lastId);
  });

  it("still opens when the revision cannot be written", () => {
    const storage = {
      ...rawStorage(),
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    } as Storage;

    expect(() => loadCursors(storage)).not.toThrow();
    expect(loadCursors(storage)).toEqual({});
  });
});

describe("verifyCursors", () => {
  const cursor = (entity: string, lastId: string) => ({
    entity,
    updatedAt: new Date("2026-11-19T08:00:00.000Z"),
    lastId,
  });

  it("keeps a cursor whose last record is on the device", async () => {
    const cursors = { animals: cursor("animals", "A1") };
    const kept = await verifyCursors(cursors, { has: async () => true });
    expect(kept).toEqual(cursors);
  });

  it("drops a cursor whose records were cleared, so that entity pulls from the start", async () => {
    // The phone that showed only today's edits: its records were gone from
    // IndexedDB, but the cursors in localStorage still said "up to date".
    const kept = await verifyCursors(
      { animals: cursor("animals", "A1"), tasks: cursor("tasks", "T1") },
      { has: async (entity) => entity === "tasks" },
    );
    expect(Object.keys(kept)).toEqual(["tasks"]);
  });

  it("keeps the purge-note cursor, which has no table to check", async () => {
    // Applied, never stored: it used to be dropped on every open, so every open
    // asked for all the purge notes again.
    const cursors = { syncPurges: cursor("syncPurges", "P1") };
    const kept = await verifyCursors(cursors, { has: async () => false });
    expect(kept).toEqual(cursors);
  });

  it("keeps a cursor whose last record was purged while the table is full", async () => {
    const cursors = { animals: cursor("animals", "A1") };
    const kept = await verifyCursors(cursors, { has: async () => false, any: async () => true });
    expect(kept).toEqual(cursors);
  });

  it("still drops a cursor when the table is empty", async () => {
    const kept = await verifyCursors(
      { animals: cursor("animals", "A1") },
      { has: async () => false, any: async () => false },
    );
    expect(kept).toEqual({});
  });

  it("trusts nothing when the store cannot be read", async () => {
    const kept = await verifyCursors(
      { animals: cursor("animals", "A1") },
      {
        has: async () => {
          throw new Error("IndexedDB unavailable");
        },
      },
    );
    expect(kept).toEqual({});
  });
});

describe("whether this device has the farm on it yet (audit A14)", () => {
  it("has not, on a new device", () => {
    expect(loadCaughtUp(fakeStorage())).toBe(false);
  });

  it("has, once a pull has finished", () => {
    const storage = fakeStorage();
    saveCaughtUp(true, storage);
    expect(loadCaughtUp(storage)).toBe(true);
  });

  it("has not, when a first pull was cut short, even with cursors saved", () => {
    const storage = fakeStorage();
    saveCaughtUp(false, storage);
    saveCursors(CURSORS, storage);
    expect(loadCaughtUp(storage)).toBe(false);
  });

  it("has, on a device that pulled before the answer was kept", () => {
    // A full phone opened with no signal must not be told it is empty.
    const storage = fakeStorage();
    saveCursors(CURSORS, storage);
    expect(loadCaughtUp(storage)).toBe(true);
  });
});

describe("cursors when the storage is full", () => {
  it("drops the saved screen copies to keep the cursors", () => {
    const data = new Map<string, string>([
      ["gf:open-snapshot:admin:u1", "x"],
      ["gf:open-snapshot:admin:u1:/admin", "y".repeat(10)],
    ]);
    let full = true;
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (full && key === "galaxy-farm:cursors")
          throw new DOMException("full", "QuotaExceededError");
        data.set(key, value);
      },
      removeItem: (key: string) => {
        data.delete(key);
        full = false;
      },
      key: (index: number) => [...data.keys()][index] ?? null,
      get length() {
        return data.size;
      },
    } as unknown as Storage;

    saveCursors(CURSORS, storage);

    expect(data.has("galaxy-farm:cursors")).toBe(true);
    expect([...data.keys()].some((key) => key.startsWith("gf:open-snapshot:"))).toBe(false);
  });
});

describe("verifyCursorsWithRetry", () => {
  const noWait = { wait: async () => undefined };

  it("keeps every cursor when the first read fails and the second works", async () => {
    let calls = 0;
    const kept = await verifyCursorsWithRetry(
      CURSORS,
      {
        has: async () => {
          calls += 1;
          if (calls === 1) throw new Error("Connection to Indexed Database server lost");
          return true;
        },
      },
      noWait,
    );

    expect(Object.keys(kept)).toEqual(["animals"]);
  });

  it("still drops a cursor whose record is not on the device", async () => {
    const kept = await verifyCursorsWithRetry(CURSORS, { has: async () => false }, noWait);

    expect(kept).toEqual({});
  });

  it("keeps the stored cursors when the store never becomes readable", async () => {
    const kept = await verifyCursorsWithRetry(
      CURSORS,
      {
        has: async () => {
          throw new Error("unreadable");
        },
      },
      noWait,
    );

    expect(kept).toBe(CURSORS);
  });
});
