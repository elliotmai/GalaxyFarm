-- Withdrawal for a flock and its eggs (POULTRY-R12, POULTRY-R28; X-R11).
--
-- A flock keeps the medicine it was given as a short list: the day, the name
-- on the bottle, the lot, and the days its eggs are held after it. A feed
-- says whether a drug is in it, the days eggs are held after the last
-- feeding, and whether its tag says "not for laying hens". An egg sale or
-- gift logged while a flock's eggs are held keeps the reason it went anyway.
--
-- All nullable: nothing already recorded changes, and a flock with no
-- medicine and no medicated feed holds nothing.

ALTER TABLE "flocks" ADD COLUMN IF NOT EXISTS "medicines" jsonb;
ALTER TABLE "feed_types" ADD COLUMN IF NOT EXISTS "medicated" boolean;
ALTER TABLE "feed_types" ADD COLUMN IF NOT EXISTS "egg_withdrawal_days" integer;
ALTER TABLE "feed_types" ADD COLUMN IF NOT EXISTS "not_for_layers" boolean;
ALTER TABLE "egg_dispositions" ADD COLUMN IF NOT EXISTS "hold_reason" text;
