-- Owner herds (Eli, 2026-12-01).
--
-- Every animal gets her color (required on every add and edit from here
-- on), marks (brands, build, markings), breed and GLXY halter color. Color,
-- markings and breed are copied across from the cattle papers where those
-- already said. Notes about animals and moves between owners' herds become
-- records of their own. A contact can be marked as one whose cattle the farm
-- no longer takes. Within one herd no two animals with a color share
-- tag color, tag number, color and marks.

ALTER TABLE "contacts" ADD COLUMN IF NOT EXISTS "do_not_book" boolean;
--> statement-breakpoint
ALTER TABLE "animals" ADD COLUMN IF NOT EXISTS "color" text;
--> statement-breakpoint
ALTER TABLE "animals" ADD COLUMN IF NOT EXISTS "marks" text;
--> statement-breakpoint
ALTER TABLE "animals" ADD COLUMN IF NOT EXISTS "breed" text;
--> statement-breakpoint
ALTER TABLE "animals" ADD COLUMN IF NOT EXISTS "halter_color" text;
--> statement-breakpoint
UPDATE "animals" a SET
  "color" = COALESCE(a."color", NULLIF(btrim(p."colour"), '')),
  "marks" = COALESCE(a."marks", NULLIF(btrim(p."markings"), '')),
  "breed" = COALESCE(a."breed", NULLIF(array_to_string(ARRAY(SELECT jsonb_array_elements_text(p."breed")), ', '), ''))
FROM "cattle_profiles" p
WHERE p."animal_id" = a."id" AND p."deleted_at" IS NULL
  AND (p."colour" IS NOT NULL OR p."markings" IS NOT NULL OR jsonb_typeof(p."breed") = 'array');
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "animal_notes" (
	"id" text PRIMARY KEY NOT NULL,
	"property_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"deleted_reason" text,
	"animal_ids" text[] DEFAULT '{}' NOT NULL,
	"noted_on" timestamp with time zone NOT NULL,
	"body" text NOT NULL,
	"written_by" text,
	"shared_with_owner" boolean NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "animal_notes_property_idx" ON "animal_notes" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "animal_notes_sync_cursor_idx" ON "animal_notes" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "animal_notes_live_idx" ON "animal_notes" USING btree ("property_id") WHERE "animal_notes"."deleted_at" is null;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "animal_notes_animals_idx" ON "animal_notes" USING gin ("animal_ids");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ownership_changes" (
	"id" text PRIMARY KEY NOT NULL,
	"property_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"deleted_reason" text,
	"animal_id" text NOT NULL,
	"from_owner_id" text,
	"to_owner_id" text,
	"changed_on" timestamp with time zone NOT NULL,
	"reason" text NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ownership_changes_property_idx" ON "ownership_changes" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ownership_changes_sync_cursor_idx" ON "ownership_changes" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ownership_changes_live_idx" ON "ownership_changes" USING btree ("property_id") WHERE "ownership_changes"."deleted_at" is null;
--> statement-breakpoint
-- The herd key. Animals with no color yet predate the rule and are left out
-- until someone gives them one; the app asks.
CREATE UNIQUE INDEX IF NOT EXISTS "animals_herd_key_idx" ON "animals" (
	"property_id",
	(CASE WHEN "ownership" = 'client' AND "owner_id" IS NOT NULL THEN "owner_id" ELSE 'own' END),
	lower(btrim(COALESCE("tag_color", ''))),
	lower(btrim(COALESCE("tag_number", ''))),
	lower(btrim("color")),
	lower(btrim(COALESCE("marks", '')))
) WHERE "deleted_at" IS NULL AND "color" IS NOT NULL AND btrim("color") <> '';
