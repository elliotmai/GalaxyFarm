-- A show entry, typed in by hand (design requirements 2026-12-10, build step 11;
-- SHOW-R1, SHOW-R11, the show box).
--
-- When entries close and the fee, the class she shows in and who entered her
-- (the farm or the calf's owner, Q23); how she placed, out of how many, the
-- premium and what the judge said; and the show box as a packing list with a
-- tick a line. The fee and premium are money as elsewhere, { cents }.
--
-- All nullable: every entry already made reads as it did, its free-text
-- result kept.

ALTER TABLE "show_entries" ADD COLUMN IF NOT EXISTS "entries_close_on" timestamp with time zone;
ALTER TABLE "show_entries" ADD COLUMN IF NOT EXISTS "entry_fee" jsonb;
ALTER TABLE "show_entries" ADD COLUMN IF NOT EXISTS "show_class" text;
ALTER TABLE "show_entries" ADD COLUMN IF NOT EXISTS "entered_by" text;
ALTER TABLE "show_entries" ADD COLUMN IF NOT EXISTS "placing" integer;
ALTER TABLE "show_entries" ADD COLUMN IF NOT EXISTS "entrants" integer;
ALTER TABLE "show_entries" ADD COLUMN IF NOT EXISTS "premium" jsonb;
ALTER TABLE "show_entries" ADD COLUMN IF NOT EXISTS "judge_remarks" text;
ALTER TABLE "show_entries" ADD COLUMN IF NOT EXISTS "packing" jsonb;
