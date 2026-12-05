-- QuickBooks history (Eli, 2026-12-05).
--
-- Past ZNT invoices, read from QuickBooks (read-only), turned into herd history:
-- one row per thing an invoice line says happened (a stay, an A.I., a shot,
-- semen sold or stored). Every row names its source invoice, so nothing is
-- mistaken for live data. Anything unclear goes to history_review_items for a
-- person to settle instead of being guessed. Four new tables only; old code
-- ignores them. Undo: delete rows where import_batch = '<batch>' (animals and
-- contacts the import created are listed in qb_import_rows).

CREATE TABLE IF NOT EXISTS "qb_customer_links" (
  "id" text PRIMARY KEY NOT NULL,
  "property_id" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone NOT NULL,
  "deleted_at" timestamp with time zone,
  "deleted_by" text,
  "deleted_reason" text,
  "contact_id" text NOT NULL,
  "qb_customer_id" text NOT NULL,
  "qb_display_name" text NOT NULL,
  "import_batch" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "herd_history_events" (
  "id" text PRIMARY KEY NOT NULL,
  "property_id" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone NOT NULL,
  "deleted_at" timestamp with time zone,
  "deleted_by" text,
  "deleted_reason" text,
  "owner_id" text NOT NULL,
  "animal_id" text,
  "kind" text NOT NULL,
  "event_date" timestamp with time zone,
  "invoice_date" timestamp with time zone NOT NULL,
  "details" jsonb NOT NULL,
  "source" text NOT NULL DEFAULT 'quickbooks',
  "qb_invoice_id" text NOT NULL,
  "qb_doc_number" text,
  "qb_line" integer,
  "source_text" text,
  "uncertain" boolean NOT NULL DEFAULT false,
  "note" text,
  "import_batch" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "history_review_items" (
  "id" text PRIMARY KEY NOT NULL,
  "property_id" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone NOT NULL,
  "deleted_at" timestamp with time zone,
  "deleted_by" text,
  "deleted_reason" text,
  "owner_id" text,
  "animal_id" text,
  "kind" text NOT NULL,
  "summary" text NOT NULL,
  "details" jsonb NOT NULL,
  "qb_invoice_id" text,
  "resolved_at" timestamp with time zone,
  "resolution" text,
  "import_batch" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "qb_import_rows" (
  "id" text PRIMARY KEY NOT NULL,
  "property_id" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone NOT NULL,
  "deleted_at" timestamp with time zone,
  "deleted_by" text,
  "deleted_reason" text,
  "entity" text NOT NULL,
  "entity_id" text NOT NULL,
  "import_batch" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "herd_history_events_owner_idx" ON "herd_history_events" ("owner_id", "event_date");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "herd_history_events_animal_idx" ON "herd_history_events" ("animal_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "herd_history_events_invoice_idx" ON "herd_history_events" ("qb_invoice_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "history_review_items_owner_idx" ON "history_review_items" ("owner_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "qb_customer_links_contact_idx" ON "qb_customer_links" ("contact_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "qb_import_rows_batch_idx" ON "qb_import_rows" ("import_batch");
