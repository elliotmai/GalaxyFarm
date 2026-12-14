import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * "Delete for good" over sync is owner-only (§4.5 clause 4). A member's device
 * may write the record, but a purge it posts is refused before anything is
 * applied, whatever the screen offered. Made-up ids.
 */

const state = vi.hoisted(() => ({
  role: "member" as string,
  applied: [] as unknown[],
}));

vi.mock("@/lib/auth", () => ({
  currentActor: async () => ({
    id: "01ARZ3NDEKTSV4RRFFQ69G5FU1",
    role: state.role,
    propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FP1",
  }),
}));
vi.mock("@/lib/credential-store", () => ({ database: () => ({}) }));
vi.mock("@/lib/change-stamp", () => ({
  applyPushAndMark: async (_db: unknown, entries: readonly { id: string }[]) => {
    state.applied.push(...entries);
    return { accepted: entries.map((entry) => entry.id), rejected: [], audit: [] };
  },
}));

const { POST } = await import("../app/api/sync/push/route.js");

const purge = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5PE1",
  operation: "purge",
  patch: { entity: "animals", recordId: "01ARZ3NDEKTSV4RRFFQ69G5FA1", changes: [] },
  queuedAt: "2026-12-13T12:00:00Z",
  deviceId: "phone",
  attempts: 0,
};

async function push(): Promise<{ rejected: { id: string; reason: string }[] }> {
  const response = await POST(
    new Request("http://farm.test/api/sync/push", {
      method: "POST",
      body: JSON.stringify({ entries: [purge] }),
    }),
  );
  return (await response.json()) as { rejected: { id: string; reason: string }[] };
}

beforeEach(() => {
  state.applied = [];
});

describe("a purge pushed over sync", () => {
  it("is refused for a member, with nothing applied", async () => {
    state.role = "member";
    const result = await push();
    expect(result.rejected).toEqual([
      { id: purge.id, reason: expect.stringMatching(/only the owner/) },
    ]);
    expect(state.applied).toEqual([]);
  });

  it("goes through for the owner", async () => {
    state.role = "owner";
    const result = await push();
    expect(result.rejected).toEqual([]);
    expect(state.applied).toHaveLength(1);
  });
});
