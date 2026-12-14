import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A paired barn screen pushes what it records in the farm app (the owner,
 * 2026-12-14: it records everything a person can, deletes too). A screen
 * locked to one board does not, and neither does a sitter. Made-up ids.
 */

const DEVICE = "01ARZ3NDEKTSV4RRFFQ69G5DV1";

const state = vi.hoisted(() => ({
  role: "kiosk" as string,
  locked: undefined as string | undefined,
  missing: false,
  applied: [] as unknown[],
}));

vi.mock("@/lib/auth", () => ({
  currentActor: async () => ({
    id: "01ARZ3NDEKTSV4RRFFQ69G5DV1",
    role: state.role,
    propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FP1",
    ...(state.role === "kiosk" ? { deviceId: "01ARZ3NDEKTSV4RRFFQ69G5DV1" } : {}),
  }),
}));
vi.mock("@/lib/device-store", () => ({
  findDevice: async () =>
    state.missing
      ? undefined
      : {
          id: "01ARZ3NDEKTSV4RRFFQ69G5DV1",
          propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FP1",
          name: "Barn tablet",
          ...(state.locked === undefined ? {} : { lockedToBoard: state.locked }),
        },
}));
vi.mock("@/lib/credential-store", () => ({ database: () => ({}) }));
vi.mock("@/lib/change-stamp", () => ({
  applyPushAndMark: async (_db: unknown, entries: readonly { id: string }[]) => {
    state.applied.push(...entries);
    return { accepted: entries.map((entry) => entry.id), rejected: [], audit: [] };
  },
}));

const { POST } = await import("../app/api/sync/push/route.js");

function entry(id: string, operation: "update" | "purge") {
  return {
    id,
    operation,
    patch: {
      entity: "animals",
      recordId: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
      changes:
        operation === "update"
          ? [
              {
                field: "notes",
                value: "Limping, front left",
                at: "2026-12-14T12:00:00Z",
                deviceId: DEVICE,
              },
            ]
          : [],
    },
    queuedAt: "2026-12-14T12:00:00Z",
    deviceId: DEVICE,
    attempts: 0,
  };
}

async function push(entries: readonly unknown[]) {
  return POST(
    new Request("http://farm.test/api/sync/push", {
      method: "POST",
      body: JSON.stringify({ entries }),
    }),
  );
}

beforeEach(() => {
  state.role = "kiosk";
  state.locked = undefined;
  state.missing = false;
  state.applied = [];
});

describe("a barn screen's push", () => {
  it("applies an edit from an unlocked screen", async () => {
    const response = await push([entry("01ARZ3NDEKTSV4RRFFQ69G5PE1", "update")]);
    expect(response.status).toBe(200);
    expect(state.applied).toHaveLength(1);
  });

  it("still refuses a delete for good, which only the owner has", async () => {
    const response = await push([entry("01ARZ3NDEKTSV4RRFFQ69G5PE2", "purge")]);
    const body = (await response.json()) as { rejected: { reason: string }[] };
    expect(body.rejected[0]?.reason).toMatch(/only the owner/);
    expect(state.applied).toHaveLength(0);
  });

  it("refuses a screen locked to one board", async () => {
    state.locked = "eggs";
    const response = await push([entry("01ARZ3NDEKTSV4RRFFQ69G5PE3", "update")]);
    expect(response.status).toBe(403);
    expect(state.applied).toHaveLength(0);
  });

  it("refuses a screen it cannot find", async () => {
    state.missing = true;
    const response = await push([entry("01ARZ3NDEKTSV4RRFFQ69G5PE4", "update")]);
    expect(response.status).toBe(403);
    expect(state.applied).toHaveLength(0);
  });

  it("still refuses a housesitter", async () => {
    state.role = "housesitter";
    const response = await push([entry("01ARZ3NDEKTSV4RRFFQ69G5PE5", "update")]);
    expect(response.status).toBe(403);
  });
});
