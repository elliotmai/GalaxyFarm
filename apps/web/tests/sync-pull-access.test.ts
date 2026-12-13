import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

/**
 * Who a sync pull answers (spec §4.3). A pull hands over every synced table
 * for the property, so it is only for a role that may read the whole record.
 * The roles with a narrower view get an empty answer, and never a query.
 */

const state = vi.hoisted(() => ({
  actor: undefined as Record<string, unknown> | undefined,
  pulls: 0,
  stamp: undefined as string | undefined,
  settledBefore: undefined as Date | undefined,
}));

vi.mock("@/lib/auth", () => ({ currentActor: async () => state.actor }));
vi.mock("@/lib/change-stamp", async (actual) => ({
  ...(await actual<Record<string, unknown>>()),
  currentStamp: async () => state.stamp,
}));
vi.mock("@/lib/credential-store", () => ({ database: () => ({}) }));
vi.mock("@/lib/device-store", () => ({ isDeviceLive: async () => true }));
vi.mock("@galaxy-farm/infra-db", () => ({
  pullSince: async (_db: unknown, context: { settledBefore?: Date }) => {
    state.pulls += 1;
    state.settledBefore = context.settledBefore;
    return [{ entity: "animals", rows: [], cursor: undefined }];
  },
  retryOnDroppedConnection: (run: () => unknown) => run(),
  syncedEntities: () => ["animals"],
}));

const { POST } = await import("../app/api/sync/pull/route.js");
const { SETTLE_MS, stampSettled } = await import("@/lib/change-stamp");

const PERSON = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid,
  propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid,
};

const pull = () =>
  POST(
    new Request("https://farm.example/api/sync/pull", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cursors: {} }),
    }),
  );

beforeEach(() => {
  state.pulls = 0;
  state.stamp = undefined;
});

describe("who a sync pull answers", () => {
  it.each(["owner", "member", "kiosk"])("gives a %s the property's records", async (role) => {
    state.actor = { ...PERSON, role, deviceId: PERSON.id };
    const body = (await (await pull()).json()) as { pages: unknown[] };
    expect(body.pages).toHaveLength(1);
    expect(state.pulls).toBe(1);
  });

  it.each(["customer", "housesitter", "breeder"])(
    "gives a %s nothing, and never runs the query",
    async (role) => {
      const day = 86_400_000;
      state.actor = {
        ...PERSON,
        role,
        // Inside the window: the refusal is the role's, not the calendar's.
        accessWindow: { from: new Date(Date.now() - day), to: new Date(Date.now() + day) },
      };
      const response = await pull();
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ pages: [] });
      expect(state.pulls).toBe(0);
    },
  );

  it("refuses a request with no session", async () => {
    state.actor = undefined;
    expect((await pull()).status).toBe(401);
  });
});

describe("a pull and writes still committing", () => {
  const owner = () => ({ ...PERSON, role: "owner", deviceId: PERSON.id });
  const stampAt = (ms: number) => `${ms.toString(36)}-x`;

  it("holds back the last few seconds of writes", async () => {
    state.actor = owner();
    const before = Date.now();
    await pull();
    expect(state.settledBefore!.getTime()).toBeLessThanOrEqual(before - SETTLE_MS + 1000);
    expect(state.settledBefore!.getTime()).toBeGreaterThan(before - SETTLE_MS - 5000);
  });

  it("does not hand out a stamp whose writes may still be held back", async () => {
    state.actor = owner();
    state.stamp = stampAt(Date.now() - 1000);
    const body = (await (await pull()).json()) as { stamp?: string };
    expect(body.stamp).toBeUndefined();
  });

  it("hands out a stamp once its writes have settled", async () => {
    state.actor = owner();
    state.stamp = stampAt(Date.now() - SETTLE_MS - 1000);
    const body = (await (await pull()).json()) as { stamp?: string };
    expect(body.stamp).toBe(state.stamp);
  });
});

describe("stampSettled", () => {
  it("reads the time the stamp was made", () => {
    const at = 1_800_000_000_000;
    expect(stampSettled(`${at.toString(36)}-a`, at + SETTLE_MS + 1)).toBe(true);
    expect(stampSettled(`${at.toString(36)}-a`, at + SETTLE_MS)).toBe(false);
    expect(stampSettled("-no-time", at)).toBe(false);
  });
});
