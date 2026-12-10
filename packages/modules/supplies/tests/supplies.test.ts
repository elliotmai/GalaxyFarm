import { describe, expect, it } from "vitest";

import { fromDollars, type Ulid } from "@galaxy-farm/core";

import {
  isLowStock,
  purchaseTotal,
  stockByItem,
  stockOnHand,
  supplySpend,
  supplyItemSchema,
  usageRefusal,
  supplyPurchaseSchema,
  supplyUsageSchema,
  usageCostFor,
  type SupplyItem,
  type SupplyPurchase,
  type SupplyUsage,
} from "../src/domain/supply-item.js";
import {
  assignedTo,
  currentlyAssigned,
  durableAssignmentSchema,
  goneByItem,
  inService,
  type DurableAssignment,
} from "../src/domain/durable.js";

/** Supplies (spec §5.11, added v0.3). */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const AT = new Date("2026-08-11T12:00:00Z");
const base = { propertyId: id(0), createdAt: AT, updatedAt: AT };

const shavings: SupplyItem = {
  id: id(1),
  ...base,
  name: "Shavings",
  kind: "consumable",
  category: "bedding",
  unit: "bag",
  openingQty: 20,
  reorderThreshold: 6,
};

const panels: SupplyItem = {
  id: id(2),
  ...base,
  name: "Corral panels",
  kind: "durable",
  category: "pen_hardware",
  unit: "each",
  openingQty: 24,
};

const purchase = (over: Partial<SupplyPurchase> = {}): SupplyPurchase => ({
  id: id(10),
  ...base,
  supplyItemId: id(1),
  quantity: 12,
  unitCost: fromDollars(7.5),
  purchasedOn: new Date("2026-07-01"),
  ...over,
});

const usage = (over: Partial<SupplyUsage> = {}): SupplyUsage => ({
  id: id(20),
  ...base,
  supplyItemId: id(1),
  quantity: 4,
  usedOn: new Date("2026-08-01"),
  ...over,
});

describe("stockOnHand", () => {
  it("is opening plus purchases minus usage", () => {
    expect(stockOnHand(shavings, [purchase()], [usage()])).toBe(28);
  });

  it("ignores another item's records", () => {
    const other = purchase({ id: id(11), supplyItemId: id(2), quantity: 6 });
    expect(stockOnHand(shavings, [purchase(), other], [])).toBe(32);
  });
});

describe("isLowStock", () => {
  it("fires at or below the threshold", () => {
    expect(isLowStock(shavings, 6)).toBe(true);
    expect(isLowStock(shavings, 7)).toBe(false);
  });

  it("never fires for a durable", () => {
    // You do not reorder show halters when you are down to two; you buy one
    // when one breaks.
    expect(isLowStock(panels, 0)).toBe(false);
  });
});

describe("supplyItemSchema", () => {
  it("accepts both kinds", () => {
    expect(supplyItemSchema.safeParse(shavings).success).toBe(true);
    expect(supplyItemSchema.safeParse(panels).success).toBe(true);
  });

  it("refuses a reorder threshold on a durable", () => {
    const result = supplyItemSchema.safeParse({ ...panels, reorderThreshold: 4 });
    expect(result.success).toBe(false);
  });

  it("refuses a purchase or usage of nothing", () => {
    expect(supplyPurchaseSchema.safeParse({ ...purchase(), quantity: 0 }).success).toBe(false);
    expect(supplyUsageSchema.safeParse({ ...usage(), quantity: 0 }).success).toBe(false);
  });
});

describe("usageCostFor", () => {
  it("costs one animal's usage at the weighted average", () => {
    // §5.11: usage tagged to a client calf flows onto its boarding invoice.
    // The costing has to match feed's, because they land on the same invoice.
    const cheap = purchase({ quantity: 10, unitCost: fromDollars(7) });
    const dear = purchase({ id: id(12), quantity: 10, unitCost: fromDollars(9) });
    const forCalf = usage({ animalId: id(50), quantity: 3 });

    expect(usageCostFor(id(50), [forCalf], [cheap, dear])).toEqual(fromDollars(24));
  });

  it("charges nothing for usage tagged to somebody else", () => {
    expect(usageCostFor(id(51), [usage({ animalId: id(50) })], [purchase()])).toEqual(
      fromDollars(0),
    );
  });

  it("honors a billing window", () => {
    const january = usage({ animalId: id(50), usedOn: new Date("2026-01-15") });
    const august = usage({ id: id(21), animalId: id(50), usedOn: new Date("2026-08-01") });
    const window = { from: new Date("2026-07-01"), to: new Date("2026-08-31") };

    expect(usageCostFor(id(50), [january, august], [purchase()], window)).toEqual(fromDollars(30));
  });

  it("costs an item never purchased at nothing rather than throwing", () => {
    expect(usageCostFor(id(50), [usage({ animalId: id(50) })], [])).toEqual(fromDollars(0));
  });
});

// ---------------------------------------------------------------- durables

const assignment = (over: Partial<DurableAssignment> = {}): DurableAssignment => ({
  id: id(30),
  ...base,
  supplyItemId: id(2),
  quantity: 1,
  animalId: id(50),
  condition: "good",
  periodFrom: new Date("2026-06-01"),
  ...over,
});

describe("durable assignments", () => {
  it("says which halter is on which calf today", () => {
    expect(assignedTo([assignment()], id(50), AT)).toHaveLength(1);
    expect(assignedTo([assignment()], id(51), AT)).toEqual([]);
  });

  it("stops counting one that has been handed back", () => {
    const closed = assignment({ periodTo: new Date("2026-07-01") });
    expect(currentlyAssigned([closed], AT)).toEqual([]);
  });

  it("refuses to retire something without closing the assignment", () => {
    // Otherwise a retired halter still shows as being on a calf.
    const result = durableAssignmentSchema.safeParse({ ...assignment(), condition: "retired" });
    expect(result.success).toBe(false);
  });

  it("accepts a retirement that is properly closed", () => {
    const result = durableAssignmentSchema.safeParse({
      ...assignment(),
      condition: "retired",
      periodTo: new Date("2026-08-01"),
    });
    expect(result.success).toBe(true);
  });

  it("takes retired and lost items off the count in service", () => {
    // Twenty-four panels with two bent into scrap is twenty-two panels, and a
    // pen laid out against twenty-four will not close.
    const scrapped = assignment({
      id: id(31),
      quantity: 2,
      condition: "retired",
      periodTo: new Date("2026-07-01"),
    });

    expect(inService(id(2), 24, [assignment(), scrapped])).toBe(22);
  });
});

describe("a purchase with no price", () => {
  // The neighbor's pallet of shavings, or a bag bought on the run with no
  // receipt: it moves the count, and it is not free (migration 0038).
  const unpriced = purchase({ id: id(12), quantity: 8, unitCost: undefined });

  it("is a valid purchase", () => {
    expect(supplyPurchaseSchema.safeParse(unpriced).success).toBe(true);
  });

  it("still moves the count", () => {
    expect(stockOnHand(shavings, [purchase(), unpriced], [])).toBe(40);
  });

  it("has no total, and is left out of the spend rather than counted as $0", () => {
    expect(purchaseTotal(unpriced)).toBeUndefined();
    expect(purchaseTotal(purchase())).toEqual(fromDollars(90));
    expect(supplySpend([purchase(), unpriced])).toEqual(fromDollars(90));
  });

  it("does not drag down the cost a calf is charged", () => {
    // 12 bags at $7.50 priced, 8 unpriced: still $7.50 a bag, not $4.50.
    const used = usage({ animalId: id(5), quantity: 2 });
    expect(usageCostFor(id(5), [used], [purchase(), unpriced])).toEqual(fromDollars(15));
  });
});

describe("stockByItem", () => {
  it("agrees with stockOnHand for every item, in one pass", () => {
    const purchases = [
      purchase(),
      purchase({ id: id(11), supplyItemId: id(2), quantity: 6 }),
      purchase({ id: id(12), quantity: 3, unitCost: undefined }),
    ];
    const used = [usage(), usage({ id: id(21), supplyItemId: id(2), quantity: 1 })];
    const stock = stockByItem([shavings, panels], purchases, used);

    expect(stock.get(shavings.id)).toBe(stockOnHand(shavings, purchases, used));
    expect(stock.get(panels.id)).toBe(stockOnHand(panels, purchases, used));
  });

  it("ignores records naming an item that is not on the list", () => {
    const stray = purchase({ id: id(13), supplyItemId: id(9) });
    expect([...stockByItem([shavings], [stray], []).keys()]).toEqual([shavings.id]);
  });
});

describe("goneByItem", () => {
  it("counts retired and lost per item, the same as inService subtracts", () => {
    const scrapped = assignment({
      id: id(31),
      quantity: 2,
      condition: "retired",
      periodTo: new Date("2026-07-01"),
    });
    const lost = assignment({
      id: id(32),
      quantity: 1,
      condition: "lost",
      periodTo: new Date("2026-07-02"),
    });
    const gone = goneByItem([assignment(), scrapped, lost]);

    expect(gone.get(id(2))).toBe(3);
    expect(24 - (gone.get(id(2)) ?? 0)).toBe(inService(id(2), 24, [assignment(), scrapped, lost]));
  });
});

describe("usageRefusal", () => {
  it("allows a use that the shelf covers, down to exactly zero", () => {
    expect(usageRefusal(5, 5)).toBeUndefined();
    expect(usageRefusal(5, 2)).toBeUndefined();
  });

  it("refuses a use the shelf cannot cover, and says what is left", () => {
    expect(usageRefusal(0, 5)).toEqual({ available: 0 });
    expect(usageRefusal(3, 5)).toEqual({ available: 3 });
  });

  it("puts an edited entry's old quantity back before judging the new one", () => {
    // Shelf holds 2 after a use of 4; editing that use up to 6 needs 4 more than is left.
    expect(usageRefusal(2, 6, 4)).toBeUndefined();
    expect(usageRefusal(2, 7, 4)).toEqual({ available: 6 });
  });
});
