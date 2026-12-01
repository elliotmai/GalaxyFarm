-- GLXY's show string (spec §5.7; Eli, 2026-12-01).
--
-- `program_enrollments`: each calf on the halter breaking and show prep
-- programme, its owner (a contact), halter colour, packages, pens, dates and
-- the daily feed and service rates the bill is counted from.
-- `training_logs`: what was worked on, milestones reached, and each barn day
-- step ticked off (`routine_step`). `show_entries`: shows and how they went.
--
-- New tables only: nothing existing is rewritten.

CREATE TABLE IF NOT EXISTS "program_enrollments" (
	"id" text PRIMARY KEY NOT NULL,
	"property_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"deleted_reason" text,
	"animal_id" text NOT NULL,
	"customer_id" text,
	"agreement_id" text,
	"halter_color" text DEFAULT '#000000' NOT NULL,
	"start_date" timestamp with time zone NOT NULL,
	"target_end_date" timestamp with time zone,
	"inside_zone_id" text,
	"outside_zone_id" text,
	"feeding_plan_id" text,
	"packages" text[] DEFAULT '{}' NOT NULL,
	"drop_off_date" timestamp with time zone,
	"est_pickup_date" timestamp with time zone,
	"owner_notes" text,
	"daily_feed_rate" jsonb,
	"daily_service_rate" jsonb,
	"walks" boolean,
	"ended_on" timestamp with time zone,
	"active" boolean NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "program_enrollments_property_idx" ON "program_enrollments" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "program_enrollments_sync_cursor_idx" ON "program_enrollments" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "program_enrollments_live_idx" ON "program_enrollments" USING btree ("property_id") WHERE "program_enrollments"."deleted_at" is null;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "training_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"property_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"deleted_reason" text,
	"enrollment_id" text NOT NULL,
	"logged_on" timestamp with time zone NOT NULL,
	"activity" text NOT NULL,
	"minutes" integer,
	"milestones_achieved" text[] DEFAULT '{}' NOT NULL,
	"notes" text,
	"visible_to_owner" boolean NOT NULL,
	"routine_step" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "training_logs_property_idx" ON "training_logs" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "training_logs_sync_cursor_idx" ON "training_logs" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "training_logs_live_idx" ON "training_logs" USING btree ("property_id") WHERE "training_logs"."deleted_at" is null;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "show_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"property_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"deleted_reason" text,
	"enrollment_id" text NOT NULL,
	"show_name" text NOT NULL,
	"show_date" timestamp with time zone NOT NULL,
	"location" text,
	"request_us_to_show" boolean NOT NULL,
	"approved" boolean,
	"notes" text,
	"result" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "show_entries_property_idx" ON "show_entries" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "show_entries_sync_cursor_idx" ON "show_entries" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "show_entries_live_idx" ON "show_entries" USING btree ("property_id") WHERE "show_entries"."deleted_at" is null;
