import { describe, expect, it, vi } from "vitest";

import type { Animal, Contact, OwnershipChange, Ulid } from "@galaxy-farm/core";
import type { HealthRecord, SaleRecord } from "@galaxy-farm/module-cattle";

import {
  existingBuyerNamed,
  isSellable,
  planSale,
  planSaleRedo,
  planSaleUndo,
  RETIRED_BEFORE_SALE_NOTE,
  recordSale,
  whyNotSellable,
  type SaleInput,
} from "@/lib/cattle-sale";

/**
 * Recording a sale writes three facts together (the sale, her status, her
 * owner). These tests pin the refusals that keep those three from drifting:
 * a sold cow cannot be sold again, a customer's cow is not sold from here,
 * a withdrawal needs a reason, and a buyer's herd is checked before anything
 * is written.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const COW = "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid;
const OTHER = "01ARZ3NDEKTSV4RRFFQ69G5A02" as Ulid;
const BUYER = "01ARZ3NDEKTSV4RRFFQ69G5B01" as Ulid;
const NEW_CONTACT = "01ARZ3NDEKTSV4RRFFQ69G5B02" as Ulid;
const NOW = new Date("2026-12-05T15:00:00Z");

function animal(over: Partial<Animal> = {}): Animal {
  return {
    id: COW,
    propertyId: PROPERTY,
    createdAt: NOW,
    updatedAt: NOW,
    species: "cattle",
    name: "Daisy",
    tagNumber: "75",
    tagColor: "green",
    color: "red",
    sex: "female",
    dobIsEstimate: false,
    status: "active",
    ownership: "own",
    safetyLevel: 1,
    photoKeys: [],
    ...over,
  } as Animal;
}

function contact(over: Partial<Contact> = {}): Contact {
  return {
    id: BUYER,
    propertyId: PROPERTY,
    createdAt: NOW,
    updatedAt: NOW,
    name: "Joplin Stockyards",
    tags: ["buyer"],
    phones: [],
    emails: [],
    ...over,
  } as Contact;
}

function input(over: Partial<SaleInput> = {}): SaleInput {
  return {
    animal: animal(),
    animals: [animal()],
    sales: [],
    health: [],
    now: NOW,
    buyer: { kind: "existing", id: BUYER },
    date: new Date("2026-12-05T12:00:00"),
    price: { cents: 250_000 },
    type: "private",
    ...over,
  };
}

function withdrawal(animalId: Ulid): HealthRecord {
  // Treatment on Dec 4 with a 28-day withdrawal: clear on Jan 1.
  return {
    id: "01ARZ3NDEKTSV4RRFFQ69G5H01",
    propertyId: PROPERTY,
    createdAt: NOW,
    updatedAt: NOW,
    animalId,
    type: "treatment",
    date: new Date("2026-12-04T12:00:00Z"),
    withdrawalDays: 28,
  } as unknown as HealthRecord;
}

describe("isSellable", () => {
  it("sells our own cattle that are still here", () => {
    expect(isSellable(animal())).toBe(true);
    expect(isSellable(animal({ status: "retired" }))).toBe(true);
  });

  it("refuses a cow that is already sold, gone, dead or not ours", () => {
    expect(isSellable(animal({ status: "sold" }))).toBe(false);
    expect(isSellable(animal({ status: "deceased" }))).toBe(false);
    expect(isSellable(animal({ status: "departed" }))).toBe(false);
    expect(isSellable(animal({ ownership: "client", ownerId: BUYER }))).toBe(false);
    expect(isSellable(animal({ species: "chicken" as Animal["species"] }))).toBe(false);
  });

  it("says why, in words, for the picker", () => {
    expect(whyNotSellable(animal({ status: "sold" }))).toBe("She has already been sold.");
    expect(whyNotSellable(animal({ ownership: "client", ownerId: BUYER }))).toMatch(
      /customer's cow.*Transfer her/,
    );
    expect(whyNotSellable(animal())).toBeUndefined();
  });
});

describe("planSale", () => {
  it("plans a clean sale of an animal with no history", () => {
    const result = planSale(input());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.draft.buyer).toEqual({ kind: "existing", id: BUYER });
      expect(result.draft.notes).toBeUndefined();
    }
  });

  it("refuses to sell a cow a second time", () => {
    const first = {
      id: "01ARZ3NDEKTSV4RRFFQ69G5S01" as Ulid,
      animalId: COW,
      date: NOW,
      price: { cents: 1 },
      type: "private",
    } as unknown as SaleRecord;
    const result = planSale(input({ sales: [first], animal: animal({ status: "active" }) }));
    expect(result.ok).toBe(false);
  });

  it("ignores a sale that was deleted (a tombstone is not a sale)", () => {
    const gone = {
      id: "01ARZ3NDEKTSV4RRFFQ69G5S02" as Ulid,
      animalId: COW,
      date: NOW,
      price: { cents: 1 },
      type: "private",
      deletedAt: NOW,
    } as unknown as SaleRecord;
    expect(planSale(input({ sales: [gone] })).ok).toBe(true);
  });

  it("refuses a sold animal before anything else", () => {
    const result = planSale(input({ animal: animal({ status: "sold" }) }));
    expect(result).toEqual({ ok: false, error: "She has already been sold." });
  });

  it("requires a reason to sell under withdrawal, and writes it on the sale", () => {
    const health = [withdrawal(COW)];
    const blocked = planSale(input({ health }));
    expect(blocked.ok).toBe(false);

    const allowed = planSale(
      input({ health, withdrawalReason: "Breeding heifer, other producer" }),
    );
    expect(allowed.ok).toBe(true);
    if (allowed.ok) expect(allowed.draft.notes).toMatch(/^Sold under withdrawal/);
    if (allowed.ok) expect(allowed.draft.notes).toMatch(/Breeding heifer, other producer$/);
  });

  it("refuses a buyer whose herd already has the same cow", () => {
    const theirs = animal({
      id: OTHER,
      ownership: "client",
      ownerId: BUYER,
      tagNumber: "75",
      tagColor: "green",
      color: "red",
    });
    const result = planSale(input({ animals: [animal(), theirs] }));
    expect(result.ok).toBe(false);
  });

  it("does not check a herd for a buyer who is only being named now", () => {
    const result = planSale(input({ buyer: { kind: "new", name: "Pat Waller" } }));
    expect(result.ok).toBe(true);
  });

  it("needs a buyer's name when the buyer is new", () => {
    const result = planSale(input({ buyer: { kind: "new", name: "  " } }));
    expect(result.ok).toBe(false);
  });
});

describe("existingBuyerNamed", () => {
  it("reuses a contact whose name matches, ignoring case and spacing", () => {
    expect(existingBuyerNamed([contact()], "  joplin stockyards ")).toBe(BUYER);
  });

  it("returns nothing for a new name or an empty one", () => {
    expect(existingBuyerNamed([contact()], "Waller")).toBeUndefined();
    expect(existingBuyerNamed([contact()], "")).toBeUndefined();
  });

  it("does not reuse a contact that was deleted", () => {
    expect(existingBuyerNamed([contact({ deletedAt: NOW })], "Joplin Stockyards")).toBeUndefined();
  });
});

describe("recordSale", () => {
  function fakeWriters(options: { readonly failMove?: boolean } = {}) {
    const calls: string[] = [];
    const ok = <T>(value: T) => ({ ok: true as const, value });
    return {
      calls,
      writers: {
        contacts: {
          create: vi.fn(async () => {
            calls.push("contact");
            return ok(contact({ id: NEW_CONTACT }));
          }),
        },
        sales: {
          create: vi.fn(async (value: Partial<SaleRecord>) => {
            calls.push(`sale:${value.counterpartyId}`);
            return ok({} as SaleRecord);
          }),
        },
        moves: {
          create: vi.fn(async (value: Partial<OwnershipChange>) => {
            calls.push(`move:${value.reason}:${value.toOwnerId}`);
            return options.failMove
              ? ({ ok: false as const, error: { kind: "validation", issues: [] } } as never)
              : ok({} as OwnershipChange);
          }),
        },
        animals: {
          update: vi.fn(async (_id: Ulid, patch: Partial<Animal>) => {
            calls.push(`animal:${patch.status}:${patch.ownerId}`);
            return ok(animal());
          }),
        },
      },
    };
  }

  it("writes the buyer, the sale, the owner change and the animal in order", async () => {
    const plan = planSale(input({ buyer: { kind: "new", name: "Pat Waller" } }));
    if (!plan.ok) throw new Error("plan should pass");
    const { writers, calls } = fakeWriters();

    const result = await recordSale(plan.draft, writers as never);

    expect(result).toEqual({ ok: true, buyerId: NEW_CONTACT });
    expect(calls).toEqual([
      "contact",
      `sale:${NEW_CONTACT}`,
      `move:sold:${NEW_CONTACT}`,
      `animal:sold:${NEW_CONTACT}`,
    ]);
  });

  it("does not make a contact for a buyer already on file", async () => {
    const plan = planSale(input());
    if (!plan.ok) throw new Error("plan should pass");
    const { writers, calls } = fakeWriters();

    await recordSale(plan.draft, writers as never);

    expect(calls).not.toContain("contact");
    expect(calls[0]).toBe(`sale:${BUYER}`);
  });

  it("keeps the state she is going to on the sale, and leaves it off when none is named", async () => {
    const written: Partial<SaleRecord>[] = [];
    const to = async (over: Partial<SaleInput>) => {
      const plan = planSale(input(over));
      if (!plan.ok) throw new Error("plan should pass");
      const { writers } = fakeWriters();
      writers.sales.create.mockImplementation(async (value: Partial<SaleRecord>) => {
        written.push(value);
        return { ok: true as const, value: {} as SaleRecord };
      });
      await recordSale(plan.draft, writers as never);
    };

    await to({ destinationState: "OK" });
    await to({});

    expect(written[0]?.destinationState).toBe("OK");
    expect("destinationState" in (written[1] ?? {})).toBe(false);
  });

  it("says which step failed, and does not claim the animal was updated", async () => {
    const plan = planSale(input());
    if (!plan.ok) throw new Error("plan should pass");
    const { writers, calls } = fakeWriters({ failMove: true });

    const result = await recordSale(plan.draft, writers as never);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/owner could not be/);
    expect(calls).not.toContain(`animal:sold:${BUYER}`);
  });
});

describe("recordSale notes a retired cow", () => {
  it("writes the change of owner with the note that undoing the sale reads", async () => {
    const moves: Partial<OwnershipChange>[] = [];
    const ok = <T>(value: T) => ({ ok: true as const, value });
    await recordSale(
      {
        animal: animal({ status: "retired" }),
        buyer: { kind: "existing", id: BUYER },
        date: SALE_DATE,
        price: { cents: 100_000 },
        type: "private",
      },
      {
        contacts: { create: vi.fn(async () => ok(contact())) },
        sales: { create: vi.fn(async () => ok({} as SaleRecord)) },
        moves: {
          create: vi.fn(async (value: Partial<OwnershipChange>) => {
            moves.push(value);
            return ok({} as OwnershipChange);
          }),
        },
        animals: { update: vi.fn(async () => ok(animal())) },
      },
    );
    expect(moves[0]?.notes).toBe(RETIRED_BEFORE_SALE_NOTE);
  });
});

const SALE_DATE = new Date("2026-12-05T12:00:00");
const SALE_ID = "01ARZ3NDEKTSV4RRFFQ69G5S01" as Ulid;
const SALE_MOVE = "01ARZ3NDEKTSV4RRFFQ69G5M01" as Ulid;
const LATER_OWNER = "01ARZ3NDEKTSV4RRFFQ69G5B09" as Ulid;

function saleRecord(over: Partial<SaleRecord> = {}): SaleRecord {
  return {
    id: SALE_ID,
    propertyId: PROPERTY,
    createdAt: NOW,
    updatedAt: NOW,
    animalId: COW,
    counterpartyId: BUYER,
    date: SALE_DATE,
    price: { cents: 250_000 },
    type: "private",
    ...over,
  } as SaleRecord;
}

function saleMove(over: Partial<OwnershipChange> = {}): OwnershipChange {
  return {
    id: SALE_MOVE,
    propertyId: PROPERTY,
    createdAt: NOW,
    updatedAt: NOW,
    animalId: COW,
    toOwnerId: BUYER,
    changedOn: SALE_DATE,
    reason: "sold",
    ...over,
  } as OwnershipChange;
}

const soldCow = () => animal({ status: "sold", ownership: "client", ownerId: BUYER });

describe("planSaleUndo", () => {
  it("puts an active cow back as ours and retires the change of owner", () => {
    const plan = planSaleUndo({
      sale: saleRecord(),
      animal: soldCow(),
      moves: [saleMove()],
    });
    expect(plan.animal).toEqual({ status: "active", ownership: "own", ownerId: undefined });
    expect(plan.retire?.id).toBe(SALE_MOVE);
    expect(plan.leftAlone).toBeUndefined();
  });

  it("puts a retired cow back as retired, from the note on the change", () => {
    const plan = planSaleUndo({
      sale: saleRecord(),
      animal: soldCow(),
      moves: [saleMove({ notes: RETIRED_BEFORE_SALE_NOTE })],
    });
    expect(plan.animal?.status).toBe("retired");
  });

  it("leaves her alone when a later change of owner stands", () => {
    const plan = planSaleUndo({
      sale: saleRecord(),
      animal: soldCow(),
      moves: [
        saleMove(),
        saleMove({
          id: "01ARZ3NDEKTSV4RRFFQ69G5M02" as Ulid,
          fromOwnerId: BUYER,
          toOwnerId: LATER_OWNER,
          changedOn: new Date("2027-01-10T12:00:00"),
          reason: "gifted",
        }),
      ],
    });
    expect(plan.animal).toBeUndefined();
    expect(plan.retire).toBeUndefined();
    expect(plan.leftAlone).toMatch(/changed since this sale/);
  });

  it("leaves her alone when her status has moved on since", () => {
    const plan = planSaleUndo({
      sale: saleRecord(),
      animal: animal({ status: "deceased", ownership: "client", ownerId: BUYER }),
      moves: [saleMove()],
    });
    expect(plan.animal).toBeUndefined();
    expect(plan.leftAlone).toBeDefined();
  });

  it("deletes the sale alone when the cow no longer exists", () => {
    expect(planSaleUndo({ sale: saleRecord(), animal: undefined, moves: [] })).toEqual({});
  });
});

describe("planSaleRedo", () => {
  const trashedMove = () => saleMove({ deletedAt: new Date("2026-12-05T16:00:00") });
  const base = {
    sale: saleRecord({ deletedAt: new Date("2026-12-05T16:00:00") }),
    animal: animal(),
    animals: [animal()],
    moves: [trashedMove()],
    sales: [] as readonly SaleRecord[],
    contacts: [contact()],
  };

  it("brings the sale back as she was sold, and the change of owner with it", () => {
    const plan = planSaleRedo(base);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.animal).toEqual({ status: "sold", ownership: "client", ownerId: BUYER });
    expect(plan.restoreMove.id).toBe(SALE_MOVE);
  });

  it("refuses when she has changed since the sale was deleted", () => {
    const plan = planSaleRedo({ ...base, animal: animal({ status: "deceased" }) });
    expect(plan.ok).toBe(false);
  });

  it("refuses when the buyer is in Trash", () => {
    const plan = planSaleRedo({
      ...base,
      contacts: [contact({ deletedAt: new Date("2026-12-05T16:00:00") })],
    });
    expect(plan).toMatchObject({ ok: false });
  });

  it("refuses when a later change of owner stands", () => {
    const plan = planSaleRedo({
      ...base,
      moves: [
        trashedMove(),
        saleMove({
          id: "01ARZ3NDEKTSV4RRFFQ69G5M03" as Ulid,
          changedOn: new Date("2027-01-10T12:00:00"),
          toOwnerId: undefined,
          reason: "corrected",
        }),
      ],
    });
    expect(plan.ok).toBe(false);
  });

  it("refuses when the change of owner was purged", () => {
    const plan = planSaleRedo({ ...base, moves: [] });
    expect(plan.ok).toBe(false);
  });

  it("refuses when she has another live sale", () => {
    const plan = planSaleRedo({
      ...base,
      sales: [saleRecord({ id: "01ARZ3NDEKTSV4RRFFQ69G5S02" as Ulid })],
    });
    expect(plan.ok).toBe(false);
  });
});
