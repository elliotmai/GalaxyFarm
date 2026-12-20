-- Egg orders: the public order page at /eggs and orders the farm types in.
--
-- Server-only, never synced (the same footing as `service_requests`): an
-- order holds a stranger's name and town. Orders come in halves of a dozen.
--
-- One new table: nothing existing is rewritten.

CREATE TABLE IF NOT EXISTS "egg_orders" (
	"id" text PRIMARY KEY NOT NULL,
	"property_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"deleted_reason" text,
	"name" text NOT NULL,
	"city" text NOT NULL,
	"half_dozens" integer NOT NULL,
	"comments" text,
	"source" text NOT NULL,
	"status" text NOT NULL,
	"filled_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "egg_orders_property_idx" ON "egg_orders" USING btree ("property_id","created_at");
