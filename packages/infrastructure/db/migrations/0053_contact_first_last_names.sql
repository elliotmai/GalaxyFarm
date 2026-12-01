-- People's first and last names (Eli, 2026-12-01): customers' cattle are
-- called by the owner's last name ("the Waller 52 cow"), so the last name has
-- to be its own field rather than the last word of whatever was typed.
--
-- New nullable columns only: `name` stays the whole name as written.

ALTER TABLE "contacts" ADD COLUMN IF NOT EXISTS "first_name" text;
--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN IF NOT EXISTS "last_name" text;
