import { describe, expect, it } from "vitest";

import {
  portalBilling,
  portalInvoices,
  portalStraws,
  type InvoiceRow,
  type StrawRow,
} from "@/lib/portal-billing-view";

/**
 * What a customer may see of their bills and stored straws (spec §5.7, §5.2).
 * The mapper is the only thing between the farm's working notes and the
 * portal, so these tests check what is left out as much as what is shown.
 */

const CONTACT = "01CONTACTAAAAAAAAAAAAAAAAA";
const OTHER = "01OTHERCONTACTBBBBBBBBBBBBB";
const DAY = new Date("2026-11-02T12:00:00Z");
const LATER = new Date("2026-12-01T12:00:00Z");

function draft(overrides: Partial<InvoiceRow> = {}): InvoiceRow {
  return {
    id: "01DRAFTAAAAAAAAAAAAAAAAAAA",
    ownerId: CONTACT,
    invoiceDate: DAY,
    lines: [
      {
        item: "A.I Service",
        description: "Bred to Angus bull, 3 cows",
        quantity: 3,
        unitCents: 3500,
        check: "Confirm the cow count with the farm",
        orderId: "01ORDERAAAAAAAAAAAAAAAAAAA",
        orderLine: 2,
      },
      {
        item: "Loyal Customer Discount",
        description: "Thank you",
        quantity: 1,
        unitCents: -1000,
      },
    ],
    status: "draft",
    quickbooksNumber: null,
    deletedAt: null,
    notes: "Ask Eli about the discount before sending",
    ...overrides,
  };
}

function straw(overrides: Partial<StrawRow> = {}): StrawRow {
  return {
    id: "01STRAWAAAAAAAAAAAAAAAAAAA",
    ownerContactId: CONTACT,
    sireName: "Duke",
    strawsOnHand: 12,
    tank: "1",
    canister: "A",
    cane: "3",
    purchasedOn: null,
    createdAt: DAY,
    deletedAt: null,
    ...overrides,
  };
}

describe("portalInvoices", () => {
  it("strips the internal fields from the lines and the draft", () => {
    const [invoice] = portalInvoices([draft()], CONTACT);
    expect(invoice).toBeDefined();
    const serialised = JSON.stringify(invoice);
    expect(serialised).not.toContain("Confirm the cow count");
    expect(serialised).not.toContain("Ask Eli about the discount");
    expect(serialised).not.toContain("orderId");
    expect(serialised).not.toContain("orderLine");
    expect(serialised).not.toContain("01ORDERAAAAAAAAAAAAAAAAAAA");
    expect(invoice?.lines[0]).not.toHaveProperty("check");
    expect(invoice?.lines[0]).not.toHaveProperty("orderId");
    expect(invoice?.lines[0]).not.toHaveProperty("orderLine");
  });

  it("keeps the item, description, quantity, unit price and line total", () => {
    const [invoice] = portalInvoices([draft()], CONTACT);
    expect(invoice?.lines[0]).toEqual({
      item: "A.I Service",
      description: "Bred to Angus bull, 3 cows",
      quantity: 3,
      unitCents: 3500,
      lineCents: 10500,
    });
  });

  it("sums the line totals, discounts included, into the total", () => {
    const [invoice] = portalInvoices([draft()], CONTACT);
    expect(invoice?.totalCents).toBe(10500 - 1000);
    expect(invoice?.lines[1]?.lineCents).toBe(-1000);
  });

  it("labels a draft or ready invoice as being prepared, with no number", () => {
    const ready = draft({
      id: "01READYAAAAAAAAAAAAAAAAAAAA",
      status: "ready",
      quickbooksNumber: "1042",
    });
    const [draftInvoice, readyInvoice] = portalInvoices([draft(), ready], CONTACT);
    expect(draftInvoice?.statusLabel).toBe("Being prepared");
    expect(draftInvoice?.issued).toBe(false);
    expect(readyInvoice?.statusLabel).toBe("Being prepared");
    expect(readyInvoice?.quickbooksNumber).toBeUndefined();
  });

  it("labels an entered invoice as issued and shows its number", () => {
    const entered = draft({ status: "entered", quickbooksNumber: " 1042 " });
    const [invoice] = portalInvoices([entered], CONTACT);
    expect(invoice?.statusLabel).toBe("Issued");
    expect(invoice?.issued).toBe(true);
    expect(invoice?.quickbooksNumber).toBe("1042");
  });

  it("leaves out the number of an entered invoice when none is set", () => {
    const entered = draft({ status: "entered", quickbooksNumber: null });
    const [invoice] = portalInvoices([entered], CONTACT);
    expect(invoice?.statusLabel).toBe("Issued");
    expect(invoice).not.toHaveProperty("quickbooksNumber");
  });

  it("never shows the internal status words", () => {
    const rows = [
      draft(),
      draft({ id: "01B", status: "ready" }),
      draft({ id: "01C", status: "entered", quickbooksNumber: "9" }),
    ];
    const serialised = JSON.stringify(portalInvoices(rows, CONTACT));
    expect(serialised.toLowerCase()).not.toContain("ready to enter");
    expect(serialised.toLowerCase()).not.toContain("entered in quickbooks");
  });

  it("leaves out deleted drafts", () => {
    const deleted = draft({ id: "01DELAAAAAAAAAAAAAAAAAAAAA", deletedAt: LATER });
    const invoices = portalInvoices([draft(), deleted], CONTACT);
    expect(invoices.map((invoice) => invoice.id)).toEqual(["01DRAFTAAAAAAAAAAAAAAAAAAA"]);
  });

  it("leaves out drafts that belong to someone else", () => {
    const theirs = draft({ id: "01THEIRSAAAAAAAAAAAAAAAAAA", ownerId: OTHER });
    const invoices = portalInvoices([draft(), theirs], CONTACT);
    expect(invoices).toHaveLength(1);
    expect(invoices[0]?.id).toBe("01DRAFTAAAAAAAAAAAAAAAAAAA");
  });

  it("lists the newest invoice first", () => {
    const newer = draft({ id: "01NEWERAAAAAAAAAAAAAAAAAA", invoiceDate: LATER });
    const invoices = portalInvoices([draft(), newer], CONTACT);
    expect(invoices.map((invoice) => invoice.id)).toEqual([
      "01NEWERAAAAAAAAAAAAAAAAAA",
      "01DRAFTAAAAAAAAAAAAAAAAAAA",
    ]);
  });
});

describe("portalStraws", () => {
  it("shows the sire, the straws, where they are kept and when they went in", () => {
    const purchased = new Date("2026-10-15T12:00:00Z");
    const [item] = portalStraws([straw({ purchasedOn: purchased })], CONTACT);
    expect(item).toEqual({
      id: "01STRAWAAAAAAAAAAAAAAAAAAA",
      sireName: "Duke",
      straws: 12,
      tank: "1",
      canister: "A",
      cane: "3",
      storedOn: purchased,
    });
  });

  it("uses when the record was created when no purchase date is set", () => {
    const [item] = portalStraws([straw()], CONTACT);
    expect(item?.storedOn).toEqual(DAY);
  });

  it("leaves out location parts that are not set or are blank", () => {
    const [item] = portalStraws([straw({ canister: null, cane: "  ", tank: null })], CONTACT);
    expect(item).not.toHaveProperty("tank");
    expect(item).not.toHaveProperty("canister");
    expect(item).not.toHaveProperty("cane");
  });

  it("excludes straws with none left", () => {
    const empty = straw({ id: "01EMPTYAAAAAAAAAAAAAAAAAAA", strawsOnHand: 0 });
    const items = portalStraws([straw(), empty], CONTACT);
    expect(items.map((item) => item.id)).toEqual(["01STRAWAAAAAAAAAAAAAAAAAAA"]);
  });

  it("excludes deleted straws and straws owned by someone else or by the farm", () => {
    const rows = [
      straw(),
      straw({ id: "01DELAAAAAAAAAAAAAAAAAAAAA", deletedAt: LATER }),
      straw({ id: "01OTHERAAAAAAAAAAAAAAAAAAA", ownerContactId: OTHER }),
      straw({ id: "01FARMAAAAAAAAAAAAAAAAAAAA", ownerContactId: null }),
    ];
    const items = portalStraws(rows, CONTACT);
    expect(items.map((item) => item.id)).toEqual(["01STRAWAAAAAAAAAAAAAAAAAAA"]);
  });
});

describe("portalBilling", () => {
  it("sums the straws stored for the customer", () => {
    const billing = portalBilling(
      [draft()],
      [
        straw({ strawsOnHand: 12 }),
        straw({ id: "01SECONDAAAAAAAAAAAAAAAAAA", sireName: "Bolt", strawsOnHand: 5 }),
        straw({ id: "01EMPTYAAAAAAAAAAAAAAAAAAA", strawsOnHand: 0 }),
        straw({ id: "01OTHERAAAAAAAAAAAAAAAAAAA", ownerContactId: OTHER, strawsOnHand: 99 }),
      ],
      CONTACT,
    );
    expect(billing.strawsTotal).toBe(17);
    expect(billing.straws).toHaveLength(2);
    expect(billing.invoices).toHaveLength(1);
  });

  it("is empty when the customer has nothing", () => {
    expect(portalBilling([], [], CONTACT)).toEqual({
      invoices: [],
      straws: [],
      strawsTotal: 0,
    });
  });
});
