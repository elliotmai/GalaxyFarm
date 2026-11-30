-- The bull planned for each of the farm's own cows in a breeding group
-- (spec §5.2). A customer's cow keeps her plan on her drop-off already.
--
-- A new nullable column only: nothing existing is rewritten.

ALTER TABLE "breeding_groups" ADD COLUMN IF NOT EXISTS "cows" jsonb;
