-- Untagged cows may repeat (Eli, 2026-12-07).
--
-- The herd key (0054) counted a blank tag as a value, so a customer could not
-- add two untagged cows of one color. Only tagged cows are told apart by their
-- tag now: the index covers animals that have a tag, and a blank tag is stored
-- as NULL so "no tag" is one value everywhere. Untagged cows are told apart by
-- their marks in the app, not by the database.

UPDATE "animals" SET
  "tag_number" = NULL,
  "updated_at" = now()
WHERE "tag_number" IS NOT NULL AND btrim("tag_number") = '';
--> statement-breakpoint
DROP INDEX IF EXISTS "animals_herd_key_idx";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "animals_herd_key_idx" ON "animals" (
	"property_id",
	(CASE WHEN "ownership" = 'client' AND "owner_id" IS NOT NULL THEN "owner_id" ELSE 'own' END),
	lower(btrim(COALESCE("tag_color", ''))),
	lower(btrim("tag_number")),
	lower(btrim("color")),
	lower(btrim(COALESCE("marks", '')))
) WHERE "deleted_at" IS NULL AND "color" IS NOT NULL AND btrim("color") <> ''
	AND "tag_number" IS NOT NULL AND btrim("tag_number") <> '';
