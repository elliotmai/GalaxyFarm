import { describe, expect, it } from "vitest";

import { can, type Actor, type Ulid } from "@galaxy-farm/core";

import { reviveActor } from "../lib/actor.js";

const wire = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5U03" as Ulid,
  role: "housesitter",
  propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid,
  accessWindow: { from: "2026-12-01T00:00:00.000Z", to: "2026-12-20T23:59:59.000Z" },
} as unknown as Actor;

describe("an actor read back from the session", () => {
  const during = new Date("2026-12-05T18:00:00.000Z");

  it("keeps a sitter inside a visit that is running", () => {
    expect(can(reviveActor(wire), "care.read", during)).toBe(true);
  });

  it("still shuts them out after it", () => {
    expect(can(reviveActor(wire), "care.read", new Date("2026-12-22T00:00:00.000Z"))).toBe(false);
  });
});
