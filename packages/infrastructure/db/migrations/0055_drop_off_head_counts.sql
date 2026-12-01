-- Owners in a breeding group by head count (Eli, 2026-12-01): adding an
-- owner says how many head they are bringing, and at the trailer each one is
-- identified from their herd or added as a new cow. No stand-in cows.
--
-- A new nullable column only: older drop-offs count their identified cattle.

ALTER TABLE "group_drop_offs" ADD COLUMN IF NOT EXISTS "expected_head" integer;
