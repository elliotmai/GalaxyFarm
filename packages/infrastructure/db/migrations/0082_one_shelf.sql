-- One shelf for sprays and engine parts (design requirements 2026-12-10,
-- build step 16; EQUIP-R9, R10, GARDEN-R7).
--
-- A shelf item can carry an engine part's number and a spray's pre-harvest
-- interval off its label. A use of an item can name the entry it went into: a
-- machine's service or repair, or a garden care entry, so the part or the
-- spray comes off the shelf with the work and goes back if the work is
-- deleted.
--
-- All nullable: every item and every use already made reads as it did.

ALTER TABLE "supply_items" ADD COLUMN IF NOT EXISTS "part_number" text;
ALTER TABLE "supply_items" ADD COLUMN IF NOT EXISTS "pre_harvest_days" integer;
ALTER TABLE "supply_usage" ADD COLUMN IF NOT EXISTS "record_id" text;
