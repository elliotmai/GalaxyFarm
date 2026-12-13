-- The lot on the bottle, kept on the treatment (CATTLE-R7, PETS-R3).
--
-- Copied onto the health record when the dose is given, like the withdrawal
-- days: the bottle is used up and deleted long before a recall or a residue
-- question asks which lot an animal got. Nullable, so nothing already
-- recorded changes.

ALTER TABLE "health_records" ADD COLUMN IF NOT EXISTS "lot_number" text;
