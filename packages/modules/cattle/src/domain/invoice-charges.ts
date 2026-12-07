import { draftTotalCents, INVOICE_ITEMS, type InvoiceLine } from "./invoice-draft.js";

/**
 * Invoice lines the farm chooses by hand (Eli, 2026-12-07): services and charges
 * for a customer, not built from a group's records.
 *
 * Pure. The builder turns the chosen rows into the same `InvoiceLine`s a
 * records-built draft carries, so the draft screen, the copy-as-text and the
 * totals all read them the same way. Nothing here is sent anywhere.
 */

/** The item a free-text "Other charge" line is billed under when none is named. */
export const OTHER_CHARGE_ITEM = "Other Services";

/** A catalog item the farm picked, with how many and, optionally, its own price. */
export interface ChosenCharge {
  /** A name from INVOICE_ITEMS, exactly as QuickBooks has it. */
  readonly item: string;
  /** Zero is allowed and drops the line. Negative and non-finite values are refused. */
  readonly quantity: number;
  /** Cents. Overrides the list price, e.g. for Semen Sale, which is priced per sale. */
  readonly unitCents?: number | undefined;
  readonly description?: string | undefined;
}

/** A free-text line: anything the farm bills that has no item of its own. */
export interface FreeCharge {
  /** A QuickBooks item name, or "Other Services" when omitted. */
  readonly item?: string | undefined;
  readonly description: string;
  readonly quantity: number;
  /** Cents. Negative for a discount. Must be a whole number of cents. */
  readonly unitCents: number;
}

export class InvoiceChargeError extends Error {
  override readonly name = "InvoiceChargeError";
}

const KNOWN_ITEMS: ReadonlySet<string> = new Set(INVOICE_ITEMS.map((item) => item.name));

const LIST_PRICE: ReadonlyMap<string, number> = new Map(
  INVOICE_ITEMS.map((item) => [item.name, item.cents] as const),
);

function checkQuantity(quantity: number, what: string): void {
  if (!Number.isFinite(quantity)) {
    throw new InvoiceChargeError(`${what}: the quantity must be a number`);
  }
  if (quantity < 0) {
    throw new InvoiceChargeError(`${what}: the quantity cannot be negative`);
  }
}

function checkItem(item: string, what: string): void {
  if (!KNOWN_ITEMS.has(item)) {
    throw new InvoiceChargeError(`${what}: "${item}" is not a QuickBooks item`);
  }
}

function checkCents(cents: number, what: string): void {
  if (!Number.isInteger(cents)) {
    throw new InvoiceChargeError(`${what}: the price must be a whole number of cents`);
  }
}

/**
 * Lines for the charges chosen. Catalog charges come first in the order given,
 * then the free-text lines. Zero quantities are dropped after validation, so a
 * row the farm left at zero still has to name a real item.
 *
 * Throws InvoiceChargeError for an unknown item, a negative or non-finite
 * quantity, or a price that is not a whole number of cents.
 */
export function buildInvoiceCharges(input: {
  readonly charges: readonly ChosenCharge[];
  readonly free?: readonly FreeCharge[] | undefined;
}): InvoiceLine[] {
  const lines: InvoiceLine[] = [];

  for (const charge of input.charges) {
    const what = `Charge "${charge.item}"`;
    checkItem(charge.item, what);
    checkQuantity(charge.quantity, what);
    if (charge.unitCents !== undefined) checkCents(charge.unitCents, what);
    if (charge.quantity === 0) continue;
    lines.push({
      item: charge.item,
      description: (charge.description ?? "").trim(),
      quantity: charge.quantity,
      unitCents: charge.unitCents ?? LIST_PRICE.get(charge.item) ?? 0,
    });
  }

  for (const [index, free] of (input.free ?? []).entries()) {
    const item = free.item ?? OTHER_CHARGE_ITEM;
    const what = `Other charge ${index + 1}`;
    checkItem(item, what);
    checkQuantity(free.quantity, what);
    checkCents(free.unitCents, what);
    if (free.quantity === 0) continue;
    lines.push({
      item,
      description: free.description.trim(),
      quantity: free.quantity,
      unitCents: free.unitCents,
    });
  }

  return lines;
}

/**
 * The totals for a set of lines, in the same math as a saved draft
 * (`draftTotalCents`), so the sheet and the saved record agree to the cent.
 */
export function invoiceTotals(lines: readonly InvoiceLine[]): { readonly subtotalCents: number } {
  return { subtotalCents: draftTotalCents({ lines }) };
}
