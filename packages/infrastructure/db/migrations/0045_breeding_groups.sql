-- Breeding groups (spec §5.2, "Breeding groups"): ZNT's breeding flow, here.
--
-- One round of the synch protocol is a `breeding_groups` row: its name, day 0
-- (CIDRs in), the farm's own cows in it and the feeding plan its client cows
-- are fed on. Each owner's drop-off is a `group_drop_offs` row naming the
-- owner (a contact), the dates and the cows, which are ordinary animals with
-- ownership 'client'. Each protocol step done for a cow is a
-- `protocol_step_logs` row, so a step can be taken back.
--
-- `breeding_records.group_id` says which group a breeding was in. A group
-- breeding may leave the sire out (the straw is the owner's), which the
-- record's schema allows only when the group is named.
--
-- `breeder_links` is the breeder's way in: he is not in the household, so he
-- opens a link instead of signing in. Only the token's hash is stored.
--
-- New tables and one nullable column: nothing existing is rewritten.

CREATE TABLE IF NOT EXISTS "breeding_groups" (
	"id" text PRIMARY KEY NOT NULL,
	"property_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"deleted_reason" text,
	"name" text NOT NULL,
	"starts_on" timestamp with time zone NOT NULL,
	"animal_ids" text[] DEFAULT '{}' NOT NULL,
	"feeding_plan_id" text,
	"closed_on" timestamp with time zone,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "group_drop_offs" (
	"id" text PRIMARY KEY NOT NULL,
	"property_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"deleted_reason" text,
	"group_id" text NOT NULL,
	"owner_id" text NOT NULL,
	"dropped_off_on" timestamp with time zone NOT NULL,
	"pick_up_on" timestamp with time zone,
	"picked_up_on" timestamp with time zone,
	"animal_ids" text[] DEFAULT '{}' NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "protocol_step_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"property_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"deleted_reason" text,
	"group_id" text NOT NULL,
	"animal_id" text NOT NULL,
	"step" text NOT NULL,
	"done_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "breeding_records" ADD COLUMN IF NOT EXISTS "group_id" text;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "breeding_groups_property_idx" ON "breeding_groups" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "breeding_groups_sync_cursor_idx" ON "breeding_groups" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "breeding_groups_live_idx" ON "breeding_groups" USING btree ("property_id") WHERE "breeding_groups"."deleted_at" is null;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "group_drop_offs_property_idx" ON "group_drop_offs" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "group_drop_offs_sync_cursor_idx" ON "group_drop_offs" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "group_drop_offs_live_idx" ON "group_drop_offs" USING btree ("property_id") WHERE "group_drop_offs"."deleted_at" is null;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "protocol_step_logs_property_idx" ON "protocol_step_logs" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "protocol_step_logs_sync_cursor_idx" ON "protocol_step_logs" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "protocol_step_logs_live_idx" ON "protocol_step_logs" USING btree ("property_id") WHERE "protocol_step_logs"."deleted_at" is null;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "breeder_links" (
	"id" text PRIMARY KEY NOT NULL,
	"property_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"deleted_reason" text,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"last_seen_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "breeder_links_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "breeder_links_property_idx" ON "breeder_links" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "breeder_links_sync_cursor_idx" ON "breeder_links" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "breeder_links_live_idx" ON "breeder_links" USING btree ("property_id") WHERE "breeder_links"."deleted_at" is null;
