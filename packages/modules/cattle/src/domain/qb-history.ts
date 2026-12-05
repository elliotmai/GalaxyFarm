import { z } from "zod";

import { baseRecordSchema, ulidSchema, type BaseRecord, type Ulid } from "@galaxy-farm/core";

/**
 * Herd history read from past QuickBooks invoices (Eli, 2026-12-05).
 *
 * One row per thing an invoice line says happened: a stay, an A.I., a shot,
 * semen sold or stored. Every row names its source invoice, so a person can
 * always check it, and nothing here is mistaken for live data. What the
 * import could not settle goes to a review item instead of being guessed.
 * The import tool writes these; the app only reads them and lets a person
 * settle a review item.
 */

export const HISTORY_KINDS = [
  "ai",
  "not_bred",
  "stay",
  "shot",
  "semen_sale",
  "semen_storage",
  "service",
  "other",
] as const;
export type HistoryKind = (typeof HISTORY_KINDS)[number];

export interface HerdHistoryEvent extends BaseRecord {
  /** The customer, a contact. */
  readonly ownerId: Ulid;
  /** The cow it happened to, when the invoice names her and she is on file. */
  readonly animalId?: Ulid | undefined;
  readonly kind: string;
  /** When it happened, when the text says. */
  readonly eventDate?: Date | undefined;
  readonly invoiceDate: Date;
  /** What the line said, by kind: sire, head, arrived, picked_up, drug... */
  readonly details: Record<string, unknown>;
  readonly source: string;
  readonly qbInvoiceId: string;
  readonly qbDocNumber?: string | undefined;
  readonly qbLine?: number | undefined;
  /** The invoice line's own words, verbatim. */
  readonly sourceText?: string | undefined;
  /** The reader was not sure; the screen says so. */
  readonly uncertain: boolean;
  readonly note?: string | undefined;
  readonly importBatch: string;
}

export const herdHistoryEventSchema = baseRecordSchema.extend({
  ownerId: ulidSchema,
  animalId: ulidSchema.optional(),
  kind: z.string().min(1).max(40),
  eventDate: z.coerce.date().optional(),
  invoiceDate: z.coerce.date(),
  details: z.record(z.string(), z.unknown()),
  source: z.string().max(40),
  qbInvoiceId: z.string().max(40),
  qbDocNumber: z.string().max(40).optional(),
  qbLine: z.number().int().optional(),
  sourceText: z.string().max(5000).optional(),
  uncertain: z.boolean(),
  note: z.string().max(2000).optional(),
  importBatch: z.string().max(80),
}) as unknown as z.ZodType<HerdHistoryEvent>;

export interface HistoryReviewItem extends BaseRecord {
  readonly ownerId?: Ulid | undefined;
  readonly animalId?: Ulid | undefined;
  readonly kind: string;
  readonly summary: string;
  readonly details: Record<string, unknown>;
  readonly qbInvoiceId?: string | undefined;
  readonly resolvedAt?: Date | undefined;
  readonly resolution?: string | undefined;
  readonly importBatch: string;
}

export const historyReviewItemSchema = baseRecordSchema.extend({
  ownerId: ulidSchema.optional(),
  animalId: ulidSchema.optional(),
  kind: z.string().min(1).max(40),
  summary: z.string().min(1).max(1000),
  details: z.record(z.string(), z.unknown()),
  qbInvoiceId: z.string().max(40).optional(),
  resolvedAt: z.coerce.date().optional(),
  resolution: z.string().max(2000).optional(),
  importBatch: z.string().max(80),
}) as unknown as z.ZodType<HistoryReviewItem>;

/** Which QuickBooks customer a contact came from. */
export interface QbCustomerLink extends BaseRecord {
  readonly contactId: Ulid;
  readonly qbCustomerId: string;
  readonly qbDisplayName: string;
  readonly importBatch: string;
}

export const qbCustomerLinkSchema = baseRecordSchema.extend({
  contactId: ulidSchema,
  qbCustomerId: z.string().max(40),
  qbDisplayName: z.string().max(200),
  importBatch: z.string().max(80),
}) as unknown as z.ZodType<QbCustomerLink>;

/** What an import created, so one batch can be undone. */
export interface QbImportRow extends BaseRecord {
  readonly entity: string;
  readonly entityId: string;
  readonly importBatch: string;
}

export const qbImportRowSchema = baseRecordSchema.extend({
  entity: z.string().max(60),
  entityId: z.string().max(60),
  importBatch: z.string().max(80),
}) as unknown as z.ZodType<QbImportRow>;
