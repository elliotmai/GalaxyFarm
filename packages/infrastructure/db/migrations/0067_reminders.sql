-- The reminder engine (design requirements 2026-12-10, build step 1).
--
-- Three things it needs that were not stored:
--
-- 1. The nitrogen in the semen tank (AI-R5, AI-R6, AI-R7). A dated depth off
--    the dipstick and whether there was frost on the outside. There is no tank
--    table: a tank is whatever the straw lines call it, so a reading carries
--    the same name. Null is the one tank nobody named.
-- 2. When a machine's registration and insurance lapse (EQUIP-R13). A title
--    has no end date, so it gets no column.
-- 3. Which notices have already gone out, so the hourly job does not send one
--    twice. Server-only: no device ever reads it.

CREATE TABLE IF NOT EXISTS "tank_readings" (
	"id" text PRIMARY KEY NOT NULL,
	"property_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"deleted_reason" text,
	"tank" text,
	"read_on" timestamp with time zone NOT NULL,
	"inches" double precision NOT NULL,
	"frost" boolean NOT NULL,
	"source" text NOT NULL,
	"read_by" text,
	"notes" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tank_readings_property_idx" ON "tank_readings" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tank_readings_sync_cursor_idx" ON "tank_readings" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tank_readings_live_idx" ON "tank_readings" USING btree ("property_id") WHERE "tank_readings"."deleted_at" is null;
--> statement-breakpoint
ALTER TABLE "equipment" ADD COLUMN IF NOT EXISTS "registration_expires_on" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "equipment" ADD COLUMN IF NOT EXISTS "insurance_expires_on" timestamp with time zone;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "reminder_sends" (
	"property_id" text NOT NULL,
	"key" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	CONSTRAINT "reminder_sends_pk" PRIMARY KEY("property_id","key")
);
