-- The numbers an animal is known by off the farm (CATTLE-R8, AI-R23).
--
-- The official eartag the federal rule asks for (9 CFR 86.4, in force since
-- 5 November 2024), the calfhood vaccination tag and a tattoo, each with the
-- day somebody last read it off the animal. A small list on the animal, one
-- entry per kind, so a health paper or a sale reads the number from one
-- place. Nullable: nothing already recorded changes, and an animal with none
-- stays as she is.

ALTER TABLE "animals" ADD COLUMN IF NOT EXISTS "identifiers" jsonb;
