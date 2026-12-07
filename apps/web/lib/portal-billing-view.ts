/**
 * What a customer may see of their invoices and stored straws (spec §5.7,
 * §5.2, Eli 2026-12-05).
 *
 * Pure: no database and no framework, so the rules that keep the farm's
 * working notes off the portal can be tested on their own. The rows come in
 * shaped like the database rows; only the fields a customer is shown go out.
 *
 * Type-only imports come from the domain packages; nothing here needs them at
 * runtime, so the tests run without the rest of the build.
 */

export interface InvoiceRowLine {
  readonly item: string;
  readonly description: string;
  readonly quantity: number;
  readonly unitCents: number;
  /** Internal: a warning for the farm. Never copied out. */
  readonly check?: string | null | undefined;
  /** Internal: which semen order line this bills. Never copied out. */
  readonly orderId?: string | null | undefined;
  readonly orderLine?: number | null | undefined;
}

export interface InvoiceRow {
  readonly id: string;
  readonly ownerId: string;
  readonly invoiceDate: Date;
  readonly lines: readonly InvoiceRowLine[];
  readonly status: string;
  readonly quickbooksNumber?: string | null | undefined;
  readonly deletedAt?: Date | null | undefined;
  /** Internal: the farm's notes on the draft. Never copied out. */
  readonly notes?: string | null | undefined;
}

export interface StrawRow {
  readonly id: string;
  readonly ownerContactId?: string | null | undefined;
  readonly sireName: string;
  readonly strawsOnHand: number;
  readonly tank?: string | null | undefined;
  readonly canister?: string | null | undefined;
  readonly cane?: string | null | undefined;
  readonly purchasedOn?: Date | null | undefined;
  readonly createdAt: Date;
  readonly deletedAt?: Date | null | undefined;
}

export type PortalInvoiceStatusLabel = "Being prepared" | "Issued";

export interface PortalInvoiceLine {
  readonly item: string;
  readonly description: string;
  readonly quantity: number;
  readonly unitCents: number;
  readonly lineCents: number;
}

export interface PortalInvoice {
  readonly id: string;
  readonly date: Date;
  readonly issued: boolean;
  readonly statusLabel: PortalInvoiceStatusLabel;
  /** Only once the invoice is entered in QuickBooks and the number is typed in. */
  readonly quickbooksNumber?: string;
  readonly lines: readonly PortalInvoiceLine[];
  readonly totalCents: number;
}

export interface PortalStraw {
  readonly id: string;
  readonly sireName: string;
  readonly straws: number;
  readonly tank?: string;
  readonly canister?: string;
  readonly cane?: string;
  readonly storedOn: Date;
}

export interface PortalBilling {
  readonly invoices: readonly PortalInvoice[];
  readonly straws: readonly PortalStraw[];
  readonly strawsTotal: number;
}

/** Same rounding as the domain's lineCents: quantity times the unit price. */
function lineCents(line: Pick<PortalInvoiceLine, "quantity" | "unitCents">): number {
  return Math.round(line.quantity * line.unitCents);
}

function present(value: string | null | undefined): string | undefined {
  if (value === null || value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

function toPortalInvoice(row: InvoiceRow): PortalInvoice {
  const issued = row.status === "entered";
  const lines = row.lines.map((line) => {
    const base = {
      item: line.item,
      description: line.description,
      quantity: line.quantity,
      unitCents: line.unitCents,
    };
    return { ...base, lineCents: lineCents(base) };
  });
  const number = issued ? present(row.quickbooksNumber) : undefined;
  return {
    id: row.id,
    date: row.invoiceDate,
    issued,
    statusLabel: issued ? "Issued" : "Being prepared",
    ...(number === undefined ? {} : { quickbooksNumber: number }),
    lines,
    totalCents: lines.reduce((total, line) => total + line.lineCents, 0),
  };
}

/**
 * The customer's invoices, newest first. Deleted drafts and anyone else's
 * drafts are left out even if the query let them through.
 */
export function portalInvoices(
  rows: readonly InvoiceRow[],
  contactId: string,
): readonly PortalInvoice[] {
  return rows
    .filter((row) => row.deletedAt === undefined || row.deletedAt === null)
    .filter((row) => row.ownerId === contactId)
    .map(toPortalInvoice)
    .sort((a, b) => b.date.getTime() - a.date.getTime());
}

/**
 * The straws the farm keeps for this customer: the ones with straws still in
 * them. Storage has no due or paid state, so none is shown.
 */
export function portalStraws(rows: readonly StrawRow[], contactId: string): readonly PortalStraw[] {
  return rows
    .filter((row) => row.deletedAt === undefined || row.deletedAt === null)
    .filter((row) => row.ownerContactId === contactId)
    .filter((row) => row.strawsOnHand > 0)
    .map((row) => {
      const tank = present(row.tank);
      const canister = present(row.canister);
      const cane = present(row.cane);
      return {
        id: row.id,
        sireName: row.sireName,
        straws: row.strawsOnHand,
        ...(tank === undefined ? {} : { tank }),
        ...(canister === undefined ? {} : { canister }),
        ...(cane === undefined ? {} : { cane }),
        storedOn: row.purchasedOn ?? row.createdAt,
      };
    })
    .sort(
      (a, b) => a.sireName.localeCompare(b.sireName) || a.storedOn.getTime() - b.storedOn.getTime(),
    );
}

export function portalBilling(
  invoiceRows: readonly InvoiceRow[],
  strawRows: readonly StrawRow[],
  contactId: string,
): PortalBilling {
  const straws = portalStraws(strawRows, contactId);
  return {
    invoices: portalInvoices(invoiceRows, contactId),
    straws,
    strawsTotal: straws.reduce((total, straw) => total + straw.straws, 0),
  };
}
