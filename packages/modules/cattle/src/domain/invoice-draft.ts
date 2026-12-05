import { z } from "zod";

import { baseRecordSchema, ulidSchema, type BaseRecord, type Ulid } from "@galaxy-farm/core";

/**
 * An invoice draft (Eli, 2026-12-05).
 *
 * GalaxyFarm builds the bill for an owner from what it already knows (days on
 * the place, A.I.s, shots, semen), the farm edits it, and then the farm types
 * it into QuickBooks. Nothing here is sent to QuickBooks: `status` only says
 * how far along the farm is, and the QuickBooks invoice number is written
 * back by hand once it exists.
 */

/**
 * The items the farm bills, named exactly as they are in QuickBooks so a line
 * here is a line there, with the price QuickBooks lists for each.
 */
export const INVOICE_ITEMS = [
  { name: "Yardage-Cow", cents: 800 },
  { name: "Yardage-Cow w/Calf", cents: 900 },
  { name: "A.I Service", cents: 3500 },
  { name: "CIDR", cents: 1500 },
  { name: "Cystorelin", cents: 700 },
  { name: "Lutalyse", cents: 750 },
  { name: "7-Way Vaccination", cents: 500 },
  { name: "Wormer", cents: 400 },
  { name: "Blood sample", cents: 550 },
  { name: "Blood shipping", cents: 1000 },
  { name: "Eartag", cents: 350 },
  { name: "Semen Sale", cents: 0 },
  { name: "Semen Storage", cents: 150 },
  { name: "Other Services", cents: 0 },
  { name: "Loyal Customer Discount", cents: 0 },
] as const;

export type InvoiceItemName = (typeof INVOICE_ITEMS)[number]["name"];

export const INVOICE_STATUSES = ["draft", "ready", "entered"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const INVOICE_STATUS_LABELS: Readonly<Record<InvoiceStatus, string>> = {
  draft: "Draft",
  ready: "Ready to enter",
  entered: "Entered in QuickBooks",
};

export interface InvoiceLine {
  /** A QuickBooks item name. */
  readonly item: string;
  readonly description: string;
  readonly quantity: number;
  /** Cents. Negative for a discount. */
  readonly unitCents: number;
  /** A warning for the person reading the draft. Never part of the bill. */
  readonly check?: string | undefined;
  /** Semen from an order, so a deleted draft can free it again. */
  readonly orderId?: Ulid | undefined;
  readonly orderLine?: number | undefined;
}

export interface GroupInvoice extends BaseRecord {
  /** The customer, a contact. */
  readonly ownerId: Ulid;
  readonly groupId?: Ulid | undefined;
  readonly dropOffId?: Ulid | undefined;
  readonly invoiceDate: Date;
  readonly lines: readonly InvoiceLine[];
  readonly status: InvoiceStatus;
  /** Typed in once the invoice exists in QuickBooks. */
  readonly quickbooksNumber?: string | undefined;
  readonly notes?: string | undefined;
}

export const invoiceLineSchema = z.object({
  item: z.string().trim().min(1).max(120),
  description: z.string().max(2000),
  quantity: z.number().min(0).max(100000),
  unitCents: z.number().int(),
  check: z.string().max(300).optional(),
  orderId: ulidSchema.optional(),
  orderLine: z.number().int().min(0).optional(),
});

export const groupInvoiceSchema = baseRecordSchema.extend({
  ownerId: ulidSchema,
  groupId: ulidSchema.optional(),
  dropOffId: ulidSchema.optional(),
  invoiceDate: z.coerce.date(),
  lines: z.array(invoiceLineSchema),
  status: z.enum(INVOICE_STATUSES),
  quickbooksNumber: z.string().trim().max(40).optional(),
  notes: z.string().max(5000).optional(),
}) as unknown as z.ZodType<GroupInvoice>;

export function lineCents(line: Pick<InvoiceLine, "quantity" | "unitCents">): number {
  return Math.round(line.quantity * line.unitCents);
}

export function draftTotalCents(draft: Pick<GroupInvoice, "lines">): number {
  return draft.lines.reduce((total, line) => total + lineCents(line), 0);
}

export function dollars(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}$${Math.floor(abs / 100).toLocaleString("en-US")}.${String(abs % 100).padStart(2, "0")}`;
}

/** The draft as plain text, line by line, to read off while typing it into QuickBooks. */
export function draftAsText(
  draft: Pick<GroupInvoice, "lines" | "invoiceDate">,
  ownerName: string,
): string {
  const lines = draft.lines.map((line) => {
    const head = `${line.item} | qty ${line.quantity} x ${dollars(line.unitCents)} = ${dollars(lineCents(line))}`;
    return line.description.trim() === ""
      ? head
      : `${head}\n    ${line.description.replace(/\n/g, "\n    ")}`;
  });
  return [`Invoice for ${ownerName}`, ...lines, `Total ${dollars(draftTotalCents(draft))}`].join(
    "\n",
  );
}

/** Which semen order lines this draft bills. */
export function draftOrderLines(
  draft: Pick<GroupInvoice, "lines">,
): { orderId: Ulid; orderLine: number }[] {
  const seen = new Set<string>();
  const out: { orderId: Ulid; orderLine: number }[] = [];
  for (const line of draft.lines) {
    if (line.orderId === undefined || line.orderLine === undefined) continue;
    const key = `${line.orderId}:${line.orderLine}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ orderId: line.orderId, orderLine: line.orderLine });
  }
  return out;
}
