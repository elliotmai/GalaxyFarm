import { describe, expect, it } from "vitest";

import type { OwnershipChange, Ulid } from "@galaxy-farm/core";

import { ownershipChangeWording } from "../lib/ownership-wording";

const ANIMAL = "01ARZ3NDEKTSV4RRFFQ69G5FAV" as Ulid;
const WALLER = "01ARZ3NDEKTSV4RRFFQ69G5FB0" as Ulid;
const HANEY = "01ARZ3NDEKTSV4RRFFQ69G5FB1" as Ulid;
const DAY = new Date("2026-12-07T12:00:00Z");

const names = (id: Ulid | undefined) =>
  id === undefined ? "Ours" : id === WALLER ? "Waller" : id === HANEY ? "Haney" : "Unknown";

function move(patch: Partial<OwnershipChange>): OwnershipChange {
  return {
    id: "01ARZ3NDEKTSV4RRFFQ69G5FB2" as Ulid,
    propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FB3" as Ulid,
    createdAt: DAY,
    updatedAt: DAY,
    animalId: ANIMAL,
    changedOn: DAY,
    reason: "sold",
    ...patch,
  } as OwnershipChange;
}

describe("ownershipChangeWording", () => {
  it("reads a move from one owner to another as a transfer, never as a sale", () => {
    const row = move({ fromOwnerId: WALLER, toOwnerId: HANEY, reason: "sold" });
    expect(ownershipChangeWording(row, names)).toBe("Transferred to Haney (from Waller)");
  });

  it("reads a move into a customer's herd from ours as a transfer when no sale matches", () => {
    const row = move({ toOwnerId: HANEY, reason: "sold" });
    expect(ownershipChangeWording(row, names, [])).toBe("Transferred to Haney");
  });

  it("keeps a real sale of one of our cows worded as a sale", () => {
    const row = move({ toOwnerId: HANEY, reason: "sold" });
    const sales = [{ animalId: ANIMAL, counterpartyId: HANEY, date: DAY }];
    expect(ownershipChangeWording(row, names, sales)).toBe("Sold to Haney");
  });

  it("does not treat a customer-to-customer move as a sale even if a sale matches the buyer", () => {
    const row = move({ fromOwnerId: WALLER, toOwnerId: HANEY, reason: "sold" });
    const sales = [{ animalId: ANIMAL, counterpartyId: HANEY, date: DAY }];
    expect(ownershipChangeWording(row, names, sales)).toBe("Transferred to Haney (from Waller)");
  });

  it("reads a move back to our herd plainly", () => {
    expect(ownershipChangeWording(move({ fromOwnerId: WALLER, reason: "sold" }), names)).toBe(
      "Back in our herd from Waller",
    );
  });

  it("keeps the gift and the correction in their own words", () => {
    expect(ownershipChangeWording(move({ toOwnerId: HANEY, reason: "gifted" }), names)).toBe(
      "Gifted to Haney",
    );
    expect(
      ownershipChangeWording(
        move({ fromOwnerId: WALLER, toOwnerId: HANEY, reason: "corrected" }),
        names,
      ),
    ).toBe("Was in the wrong herd, now with Haney");
  });
});
