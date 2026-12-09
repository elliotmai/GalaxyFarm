import { describe, expect, it } from "vitest";

import {
  InvoiceChargeError,
  buildInvoiceCharges,
  draftAsText,
  invoiceTotals,
  lineCents,
} from "../src/index.js";

describe("buildInvoiceCharges", () => {
  it("bills each chosen catalog item at its list price times the quantity", () => {
    const lines = buildInvoiceCharges({
      charges: [
        { item: "Yardage-Cow", quantity: 3 },
        { item: "A.I Service", quantity: 2 },
      ],
    });
    expect(lines).toEqual([
      { item: "Yardage-Cow", description: "", quantity: 3, unitCents: 800 },
      { item: "A.I Service", description: "", quantity: 2, unitCents: 3500 },
    ]);
    expect(invoiceTotals(lines).subtotalCents).toBe(3 * 800 + 2 * 3500);
  });

  it("uses a price override in place of the list price", () => {
    const [line] = buildInvoiceCharges({
      charges: [{ item: "Semen Sale", quantity: 1, unitCents: 7500, description: "NIO 1179" }],
    });
    expect(line).toEqual({
      item: "Semen Sale",
      description: "NIO 1179",
      quantity: 1,
      unitCents: 7500,
    });
  });

  it("drops lines with a quantity of zero", () => {
    const lines = buildInvoiceCharges({
      charges: [
        { item: "Wormer", quantity: 0 },
        { item: "Eartag", quantity: 4 },
      ],
      free: [{ description: "", quantity: 0, unitCents: 999 }],
    });
    expect(lines.map((line) => line.item)).toEqual(["Eartag"]);
  });

  it("refuses an item that is not a QuickBooks item", () => {
    expect(() => buildInvoiceCharges({ charges: [{ item: "Hay bale", quantity: 1 }] })).toThrow(
      InvoiceChargeError,
    );
    expect(() =>
      buildInvoiceCharges({
        charges: [],
        free: [{ item: "Hay bale", description: "", quantity: 1, unitCents: 500 }],
      }),
    ).toThrow(InvoiceChargeError);
  });

  it("refuses a negative quantity, even when the item is fine", () => {
    expect(() => buildInvoiceCharges({ charges: [{ item: "CIDR", quantity: -1 }] })).toThrow(
      /cannot be negative/,
    );
    expect(() =>
      buildInvoiceCharges({
        charges: [],
        free: [{ description: "Bale", quantity: -2, unitCents: 500 }],
      }),
    ).toThrow(InvoiceChargeError);
  });

  it("refuses a non-finite quantity", () => {
    expect(() =>
      buildInvoiceCharges({ charges: [{ item: "CIDR", quantity: Number.NaN }] }),
    ).toThrow(InvoiceChargeError);
  });

  it("refuses a price that is not a whole number of cents", () => {
    expect(() =>
      buildInvoiceCharges({ charges: [{ item: "Semen Sale", quantity: 1, unitCents: 75.5 }] }),
    ).toThrow(/whole number of cents/);
    expect(() =>
      buildInvoiceCharges({
        charges: [],
        free: [{ description: "Hay", quantity: 1, unitCents: 10.2 }],
      }),
    ).toThrow(InvoiceChargeError);
  });

  it("bills a free-text line under Other Services when no item is named", () => {
    const lines = buildInvoiceCharges({
      charges: [],
      free: [{ description: "Hauled two bulls to the sale", quantity: 1, unitCents: 4000 }],
    });
    expect(lines).toEqual([
      {
        item: "Other Services",
        description: "Hauled two bulls to the sale",
        quantity: 1,
        unitCents: 4000,
      },
    ]);
  });

  it("keeps a named QuickBooks item on a free line and trims its description", () => {
    const [line] = buildInvoiceCharges({
      charges: [],
      free: [
        { item: "Blood shipping", description: "  overnight  ", quantity: 2, unitCents: 1000 },
      ],
    });
    expect(line).toEqual({
      item: "Blood shipping",
      description: "overnight",
      quantity: 2,
      unitCents: 1000,
    });
  });

  it("accepts a discount as a negative whole-cent price", () => {
    const lines = buildInvoiceCharges({
      charges: [{ item: "Loyal Customer Discount", quantity: 1, unitCents: -500 }],
    });
    expect(lines[0]?.unitCents).toBe(-500);
  });

  it("returns no lines for an empty set of charges", () => {
    expect(buildInvoiceCharges({ charges: [] })).toEqual([]);
    expect(invoiceTotals([]).subtotalCents).toBe(0);
  });
});

describe("invoiceTotals", () => {
  it("sums the lines with the same rounding a saved draft uses", () => {
    const lines = buildInvoiceCharges({
      charges: [{ item: "Yardage-Cow", quantity: 1.5 }],
      free: [
        { description: "Mileage", quantity: 1, unitCents: 1234 },
        { description: "Credit", quantity: 1, unitCents: -200 },
      ],
    });
    // 1.5 x 800 = 1200 (exact), plus 1234, less 200.
    expect(invoiceTotals(lines).subtotalCents).toBe(
      lines.reduce((sum, l) => sum + lineCents(l), 0),
    );
    expect(invoiceTotals(lines).subtotalCents).toBe(1200 + 1234 - 200);
  });

  it("reads back in the copy-as-text draft with the same total", () => {
    const lines = buildInvoiceCharges({
      charges: [{ item: "Eartag", quantity: 2, description: "Calves" }],
      free: [{ description: "Chute time", quantity: 1, unitCents: 2500 }],
    });
    const text = draftAsText({ lines, invoiceDate: new Date("2026-12-07T12:00:00Z") }, "Sutee");
    expect(text).toContain("Total $32.00");
    expect(text).toContain("Other Services | qty 1 x $25.00 = $25.00");
  });
});
