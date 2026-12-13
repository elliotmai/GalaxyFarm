-- Food records (design requirements 2026-12-10, build step 6; POULTRY-R2,
-- POULTRY-R13, GARDEN-R7, GARDEN-R8, GARDEN-R19).
--
-- Eggs: of a collection's total, how many came in cracked and how many dirty.
-- Cracked ones stay out of the basket and the kitchen; dirty ones count. And
-- whether eggs that left were graded or washed.
--
-- Garden care: the rate that went on, and the pre-harvest interval in days
-- from the product label. The app works out the day picking is allowed again
-- and warns; it never blocks.
--
-- Pantry: the lot on the lid, and whether a canned batch is a low-acid food,
-- which is what links it to the extension process times. No time, pressure
-- or altitude is stored.
--
-- Every column is null on the rows already there: nothing is guessed.

ALTER TABLE "egg_logs" ADD COLUMN IF NOT EXISTS "cracked" integer;
--> statement-breakpoint
ALTER TABLE "egg_logs" ADD COLUMN IF NOT EXISTS "dirty" integer;
--> statement-breakpoint
ALTER TABLE "egg_dispositions" ADD COLUMN IF NOT EXISTS "graded" boolean;
--> statement-breakpoint
ALTER TABLE "egg_dispositions" ADD COLUMN IF NOT EXISTS "washed" boolean;
--> statement-breakpoint
ALTER TABLE "garden_care_logs" ADD COLUMN IF NOT EXISTS "rate" text;
--> statement-breakpoint
ALTER TABLE "garden_care_logs" ADD COLUMN IF NOT EXISTS "pre_harvest_days" integer;
--> statement-breakpoint
ALTER TABLE "preservation_logs" ADD COLUMN IF NOT EXISTS "lot" text;
--> statement-breakpoint
ALTER TABLE "preservation_logs" ADD COLUMN IF NOT EXISTS "low_acid" boolean;
