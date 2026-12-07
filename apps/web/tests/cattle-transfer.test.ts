import { describe, expect, it, vi } from "vitest";

import type { Animal, Contact, OwnershipChange, Ulid } from "@galaxy-farm/core";

import { planTransfer, recordTransfer, saleKind } from "@/lib/cattle-transfer";

/**
 * Selling a customer's cow is a transfer of ownership, not a sale (Eli,
 * 2026-12-07): a dated change of owner to the new owner, no sale record, and
 * her history kept. These pin which cows go which way and what is refused.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const COW = "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid;
const WALLER = "01ARZ3NDEKTSV4RRFFQ69G5B01" as Ulid;
const HANEY = "01ARZ3NDEKTSV4RRFFQ69G5B02" as Ulid;
const NOW = new Date("2026-12-07T15:00:00Z");
const ON = new Date("2026-12-07T12:00:00Z");

function animal(over: Partial<Animal> = {}): Animal {
  return {
    id: COW,
    propertyId: PROPERTY,
    createdAt: NOW,
    updatedAt: NOW,
    species: "cattle",
    name: "Daisy",
    tagNumber: "52",
    tagColor: "green",
    color: "red",
    sex: "female",
    dobIsEstimate: false,
    status: "boarding",
    ownership: "client",
    ownerId: WALLER,
    safetyLevel: 1,
    photoKeys: [],
    ...over,
  } as Animal;
}

describe("saleKind", () => {
  it("sells one of ours that is still here, and transfers a customer's cow still in her herd", () => {
    expect(saleKind(animal({ ownership: "own", ownerId: undefined, status: "active" }))).toBe(
      "sale",
    );
    expect(saleKind(animal({ status: "boarding" }))).toBe("transfer");
    expect(saleKind(animal({ status: "active" }))).toBe("transfer");
  });

  it("offers neither for a cow that is gone, dead, or deleted", () => {
    expect(saleKind(animal({ status: "departed" }))).toBeUndefined();
    expect(saleKind(animal({ status: "deceased" }))).toBeUndefined();
    expect(saleKind(animal({ status: "sold", ownership: "own", ownerId: undefined }))).toBe(
      undefined,
    );
    expect(saleKind(animal({ deletedAt: NOW }))).toBeUndefined();
    expect(saleKind(animal({ species: "chicken" as Animal["species"] }))).toBeUndefined();
  });
});

describe("planTransfer", () => {
  it("plans a transfer to an existing owner on the chosen date", () => {
    const result = planTransfer({
      animal: animal(),
      animals: [animal()],
      buyer: { kind: "existing", id: HANEY },
      changedOn: ON,
    });
    expect(result.ok).toBe(true);
  });

  it("needs a new owner, and refuses the owner she already has", () => {
    const none = planTransfer({ animal: animal(), animals: [], buyer: undefined, changedOn: ON });
    expect(none.ok).toBe(false);
    const same = planTransfer({
      animal: animal(),
      animals: [],
      buyer: { kind: "existing", id: WALLER },
      changedOn: ON,
    });
    expect(same).toMatchObject({ ok: false, error: "She already belongs to that owner" });
  });

  it("needs a name for a new owner typed in", () => {
    const blank = planTransfer({
      animal: animal(),
      animals: [],
      buyer: { kind: "new", name: "  " },
      changedOn: ON,
    });
    expect(blank.ok).toBe(false);
  });

  it("refuses a cow that is ours to sell rather than transfer", () => {
    const result = planTransfer({
      animal: animal({ ownership: "own", ownerId: undefined, status: "active" }),
      animals: [],
      buyer: { kind: "existing", id: HANEY },
      changedOn: ON,
    });
    expect(result.ok).toBe(false);
  });

  it("refuses a new owner whose herd already has the same cow", () => {
    const twin = animal({ id: "01ARZ3NDEKTSV4RRFFQ69G5A09" as Ulid, ownerId: HANEY });
    const result = planTransfer({
      animal: animal(),
      animals: [twin],
      buyer: { kind: "existing", id: HANEY },
      changedOn: ON,
    });
    expect(result.ok).toBe(false);
  });
});

describe("recordTransfer", () => {
  it("writes a dated change of owner and her new owner, and no sale", async () => {
    const created: Partial<OwnershipChange>[] = [];
    const updates: Partial<Animal>[] = [];
    const contacts = { create: vi.fn() };
    const moves = {
      create: vi.fn(async (input: Partial<OwnershipChange>) => {
        created.push(input);
        return { ok: true as const, value: { id: "m1" } };
      }),
    };
    const animals = {
      update: vi.fn(async (_id: Ulid, patch: Partial<Animal>) => {
        updates.push(patch);
        return { ok: true as const, value: animal(patch) };
      }),
    };
    const plan = planTransfer({
      animal: animal(),
      animals: [],
      buyer: { kind: "existing", id: HANEY },
      changedOn: ON,
    });
    if (!plan.ok) throw new Error("plan refused");

    const outcome = await recordTransfer(
      plan.plan,
      {
        contacts: contacts as never,
        animals: animals as never,
        moves: moves as never,
      },
      [],
    );

    expect(outcome.ok).toBe(true);
    expect(contacts.create).not.toHaveBeenCalled();
    expect(created[0]).toMatchObject({
      animalId: COW,
      fromOwnerId: WALLER,
      toOwnerId: HANEY,
      reason: "sold",
    });
    expect(updates[0]).toMatchObject({ ownership: "client", ownerId: HANEY });
  });

  it("saves a typed new owner first, then moves her to them", async () => {
    const NEW_OWNER = "01ARZ3NDEKTSV4RRFFQ69G5C01" as Ulid;
    const contacts = {
      create: vi.fn(async (input: Partial<Contact>) => ({
        ok: true as const,
        value: { id: NEW_OWNER, name: input.name },
      })),
    };
    const moves = {
      create: vi.fn(async () => ({ ok: true as const, value: { id: "m1" } })),
    };
    const animals = {
      update: vi.fn(async () => ({ ok: true as const, value: animal() })),
    };
    const plan = planTransfer({
      animal: animal(),
      animals: [],
      buyer: { kind: "new", name: "Morrison" },
      changedOn: ON,
    });
    if (!plan.ok) throw new Error("plan refused");

    const outcome = await recordTransfer(
      plan.plan,
      { contacts: contacts as never, animals: animals as never, moves: moves as never },
      [],
    );

    expect(outcome.ok).toBe(true);
    expect(contacts.create).toHaveBeenCalledTimes(1);
    expect(moves.create).toHaveBeenCalledWith(expect.objectContaining({ toOwnerId: NEW_OWNER }));
  });
});
