-- Flock basics (design requirements 2026-12-10, build step 12; POULTRY-R1,
-- R5, R9, R10, R11).
--
-- What a flock is kept for, the day it came and where from, the chicks in the
-- box and the dead on arrival (the same names as a meat batch), the day set
-- to switch to layer feed and the day it was done, and a brooder log of
-- chick-level temperatures. A headcount entry can now move birds to another
-- flock, which counts them in.
--
-- All nullable: every flock and entry already made reads as it did.

ALTER TABLE "flocks" ADD COLUMN IF NOT EXISTS "purpose" text;
ALTER TABLE "flocks" ADD COLUMN IF NOT EXISTS "arrived_on" timestamp with time zone;
ALTER TABLE "flocks" ADD COLUMN IF NOT EXISTS "source" text;
ALTER TABLE "flocks" ADD COLUMN IF NOT EXISTS "received" integer;
ALTER TABLE "flocks" ADD COLUMN IF NOT EXISTS "dead_on_arrival" integer;
ALTER TABLE "flocks" ADD COLUMN IF NOT EXISTS "layer_feed_on" timestamp with time zone;
ALTER TABLE "flocks" ADD COLUMN IF NOT EXISTS "layer_feed_started_on" timestamp with time zone;
ALTER TABLE "flocks" ADD COLUMN IF NOT EXISTS "brooder_readings" jsonb;
ALTER TABLE "flock_adjustments" ADD COLUMN IF NOT EXISTS "to_flock_id" text;
