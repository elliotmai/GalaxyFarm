-- Twins and flush records (design requirements 2026-12-10, build step 2a).
--
-- 1. The second calf of a calving (CATTLE-R3). Twins are one calving, so the
--    second calf is a field on it: its own vigor, sex, birth weight and the
--    animal it became. Null for every calving that made one calf.
-- 2. A flush: the donor cow, the day, the sire, and the embryos collected, as
--    a list on the flush. Where each embryo went is typed there, except an
--    embryo put in a cow on file: the ET breeding names it.
-- 3. That name, on the breeding. Deleting the breeding frees the embryo, so
--    the link is kept in one place only.

ALTER TABLE "calving_records" ADD COLUMN IF NOT EXISTS "twin" jsonb;
--> statement-breakpoint
ALTER TABLE "breeding_records" ADD COLUMN IF NOT EXISTS "embryo_id" text;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "flush_records" (
	"id" text PRIMARY KEY NOT NULL,
	"property_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"deleted_reason" text,
	"donor_id" text NOT NULL,
	"date" timestamp with time zone NOT NULL,
	"bull_id" text,
	"sire_external_id" text,
	"sire_name" text,
	"done_by" text,
	"unusable" integer,
	"embryos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "flush_records_property_idx" ON "flush_records" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "flush_records_sync_cursor_idx" ON "flush_records" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "flush_records_live_idx" ON "flush_records" USING btree ("property_id") WHERE "flush_records"."deleted_at" is null;
