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
}));

vi.mock("@/lib/auth", () => ({ currentActor: async () => state.actor }));
vi.mock("@/lib/change-stamp", () => ({ currentStamp: async () => undefined }));
vi.mock("@/lib/credential-store", () => ({ database: () => ({}) }));
vi.mock("@/lib/device-store", () => ({ isDeviceLive: async () => true }));
vi.mock("@galaxy-farm/infra-db", () => ({
  pullSince: async () => {
    state.pulls += 1;
    return [{ entity: "animals", rows: [], cursor: undefined }];
  },
  retryOnDroppedConnection: (run: () => unknown) => run(),
  syncedEntities: () => ["animals"],
}));

const { POST } = await import("../app/api/sync/pull/route.js");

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
