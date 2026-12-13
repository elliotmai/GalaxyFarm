-- Papers for a trip across a state line (CATTLE-R9, CATTLE-R31, SHOW-R7,
-- SHOW-R23).
--
-- The farm says which state it is in and what its vet wants an animal to
-- carry before she leaves it. A show entry and a sale say which state they
-- are in. An animal carries her health papers, tests and permits as a short
-- list beside her official ID, so a show or a sale in another state can name
-- the paper that covers it or say which one is missing.
--
-- All nullable: a farm with no state set is asked for no papers, and nothing
-- already recorded changes.

ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "state" text;
ALTER TABLE "properties" ADD COLUMN IF NOT EXISTS "travel_papers" jsonb;
ALTER TABLE "animals" ADD COLUMN IF NOT EXISTS "papers" jsonb;
ALTER TABLE "show_entries" ADD COLUMN IF NOT EXISTS "state" text;
ALTER TABLE "sale_records" ADD COLUMN IF NOT EXISTS "destination_state" text;
