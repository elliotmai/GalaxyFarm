import { describe, expect, it } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";

import { moveToOwner } from "../app/_components/herd-move.js";

const animal = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5FAV" as Ulid,
  ownership: "own",
  tagNumber: "601P",
  color: "Black",
  marks: "",
} as unknown as Animal;

const input = {
  toOwnerId: "01ARZ3NDEKTSV4RRFFQ69G5FAW" as Ulid,
  changedOn: new Date("2026-12-07T12:00:00Z"),
  reason: "sold" as const,
};

function mutations(moveError: unknown, animalOk = true) {
  return {
    moves: {
      create: async () =>
        moveError === undefined ? { ok: true } : { ok: false, error: moveError },
    },
    animals: {
      update: async () => (animalOk ? { ok: true } : { ok: false, error: { kind: "not-found" } }),
    },
  } as never;
}

describe("moving a cow to another owner", () => {
  it("says what was wrong with the record, in plain words, when the move is refused", async () => {
    const outcome = await moveToOwner(
      animal,
      input,
      [animal],
      mutations({
        kind: "validation",
        issues: [{ message: "Not a valid ULID", path: ["animalId"] }],
      }),
    );
    expect(outcome).toEqual({
      ok: false,
      error:
        "That move could not be saved. That record looks damaged. Refresh the page and try again. If it still fails, contact support.",
    });
  });

  it("says the record is missing when the cow is no longer there", async () => {
    const outcome = await moveToOwner(animal, input, [animal], mutations({ kind: "not-found" }));
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toMatch(/^That move could not be saved\. The record could not be found/);
  });

  it("moves her when the move is saved", async () => {
    expect(await moveToOwner(animal, input, [animal], mutations(undefined))).toEqual({ ok: true });
  });
});
