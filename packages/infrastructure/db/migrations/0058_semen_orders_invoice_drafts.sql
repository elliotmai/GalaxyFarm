-- Semen orders and invoice drafts (Eli, 2026-12-05).
--
-- A semen order is one shipment from the vendor: each line is a bull, a straw
-- count and the vendor's price per straw, plus one shipping total for the
-- whole box. An invoice draft is the bill GalaxyFarm builds for an owner from
-- a group's records; the farm edits it and types it into QuickBooks. Nothing
-- here is ever sent to QuickBooks.
--
-- Two new tables only. Old code ignores them.

CREATE TABLE IF NOT EXISTS "semen_orders" (
  "id" text PRIMARY KEY NOT NULL,
  "property_id" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone NOT NULL,
  "deleted_at" timestamp with time zone,
  "deleted_by" text,
  "deleted_reason" text,
  "ordered_on" timestamp with time zone NOT NULL,
  "vendor" text NOT NULL,
  "shipping_cents" integer NOT NULL,
  "lines" jsonb NOT NULL,
  "notes" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "invoice_drafts" (
  "id" text PRIMARY KEY NOT NULL,
  "property_id" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone NOT NULL,
  "deleted_at" timestamp with time zone,
  "deleted_by" text,
  "deleted_reason" text,
  "owner_id" text NOT NULL,
  "group_id" text,
  "drop_off_id" text,
  "invoice_date" timestamp with time zone NOT NULL,
  "lines" jsonb NOT NULL,
  "status" text NOT NULL,
  "quickbooks_number" text,
  "notes" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "semen_orders_property_idx" ON "semen_orders" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "semen_orders_sync_cursor_idx" ON "semen_orders" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "semen_orders_live_idx" ON "semen_orders" USING btree ("property_id") WHERE "semen_orders"."deleted_at" is null;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "invoice_drafts_property_idx" ON "invoice_drafts" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "invoice_drafts_sync_cursor_idx" ON "invoice_drafts" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "invoice_drafts_live_idx" ON "invoice_drafts" USING btree ("property_id") WHERE "invoice_drafts"."deleted_at" is null;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "invoice_drafts_owner_idx" ON "invoice_drafts" USING btree ("owner_id");
