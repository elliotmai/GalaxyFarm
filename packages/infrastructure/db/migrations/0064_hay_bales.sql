-- Hay on the place (feed §5.3, the bale screen).
--
-- A bale is an ordinary hay feed: its shape is its unit (round or square bale),
-- and these columns say what kind it is and what each load weighs and where it
-- is kept. Every column is nullable, so no existing feed or purchase changes,
-- and a feed with no kind is read as grass hay.

ALTER TABLE "feed_types" ADD COLUMN IF NOT EXISTS "hay_kind" text;--> statement-breakpoint
ALTER TABLE "feed_purchases" ADD COLUMN IF NOT EXISTS "weight_lb_per_unit" double precision;--> statement-breakpoint
ALTER TABLE "feed_purchases" ADD COLUMN IF NOT EXISTS "stored_at" text;
