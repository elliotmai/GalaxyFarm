-- Egg orders: people order eggs by the half dozen from a public page, and the
-- farm can enter orders by hand. Server-only, never synced; the public form
-- needs no login. Name, city, how many half dozens, optional comments.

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
