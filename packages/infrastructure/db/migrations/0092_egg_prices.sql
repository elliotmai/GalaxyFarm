-- Egg prices (Eli, 2026-12-21): a price per half dozen the farm sets, default 0.
-- At 0 the public order page shows no price at all. Each order keeps the price
-- from the day it was placed, so changing the setting never rewrites old orders.
--
-- One new column and one new server-only table: nothing existing is rewritten.

ALTER TABLE "egg_orders" ADD COLUMN IF NOT EXISTS "price_cents" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "egg_settings" (
	"property_id" text PRIMARY KEY NOT NULL,
	"price_cents" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
