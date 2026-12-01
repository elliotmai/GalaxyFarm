-- American spelling (Eli, 2026-12-01): the app says color, realized and vigor
-- everywhere, and so do the columns behind it.
--
-- Additive, like every migration here. The American columns are added and
-- filled from the British ones, which stay in place for now: the build that is
-- live while this runs still reads and writes them, and a later migration
-- drops them once nothing does. `vigor` is left nullable for the same reason
-- (the old build inserts calvings without it); that later migration makes it
-- NOT NULL again.
--
-- Every row that changes gets `updated_at = now()`, so devices pull it again
-- and their local copies pick up the new names.

ALTER TABLE "cattle_profiles" ADD COLUMN IF NOT EXISTS "color" text;
--> statement-breakpoint
UPDATE "cattle_profiles" SET "color" = "colour", "updated_at" = now()
WHERE "colour" IS NOT NULL AND "color" IS NULL;
--> statement-breakpoint
ALTER TABLE "external_animals" ADD COLUMN IF NOT EXISTS "color" text;
--> statement-breakpoint
UPDATE "external_animals" SET "color" = "colour", "updated_at" = now()
WHERE "colour" IS NOT NULL AND "color" IS NULL;
--> statement-breakpoint
ALTER TABLE "calving_records" ADD COLUMN IF NOT EXISTS "vigor" text;
--> statement-breakpoint
UPDATE "calving_records" SET "vigor" = "vigour", "updated_at" = now()
WHERE "vigour" IS NOT NULL AND "vigor" IS NULL;
--> statement-breakpoint
ALTER TABLE "planned_matings" ADD COLUMN IF NOT EXISTS "realized_as" text;
--> statement-breakpoint
ALTER TABLE "planned_matings" ADD COLUMN IF NOT EXISTS "realized_at" timestamp with time zone;
--> statement-breakpoint
UPDATE "planned_matings" SET
  "realized_as" = COALESCE("realized_as", "realised_as"),
  "realized_at" = COALESCE("realized_at", "realised_at"),
  "plan_status" = CASE WHEN "plan_status" = 'realised' THEN 'realized' ELSE "plan_status" END,
  "updated_at" = now()
WHERE ("realised_as" IS NOT NULL AND "realized_as" IS NULL)
   OR ("realised_at" IS NOT NULL AND "realized_at" IS NULL)
   OR "plan_status" = 'realised';
--> statement-breakpoint
ALTER TABLE "planned_plantings" ADD COLUMN IF NOT EXISTS "realized_as" text;
--> statement-breakpoint
ALTER TABLE "planned_plantings" ADD COLUMN IF NOT EXISTS "realized_at" timestamp with time zone;
--> statement-breakpoint
UPDATE "planned_plantings" SET
  "realized_as" = COALESCE("realized_as", "realised_as"),
  "realized_at" = COALESCE("realized_at", "realised_at"),
  "plan_status" = CASE WHEN "plan_status" = 'realised' THEN 'realized' ELSE "plan_status" END,
  "updated_at" = now()
WHERE ("realised_as" IS NOT NULL AND "realized_as" IS NULL)
   OR ("realised_at" IS NOT NULL AND "realized_at" IS NULL)
   OR "plan_status" = 'realised';
--> statement-breakpoint
ALTER TABLE "purchase_candidates" ADD COLUMN IF NOT EXISTS "realized_as" text;
--> statement-breakpoint
ALTER TABLE "purchase_candidates" ADD COLUMN IF NOT EXISTS "realized_at" timestamp with time zone;
--> statement-breakpoint
UPDATE "purchase_candidates" SET
  "realized_as" = COALESCE("realized_as", "realised_as"),
  "realized_at" = COALESCE("realized_at", "realised_at"),
  "plan_status" = CASE WHEN "plan_status" = 'realised' THEN 'realized' ELSE "plan_status" END,
  "updated_at" = now()
WHERE ("realised_as" IS NOT NULL AND "realized_as" IS NULL)
   OR ("realised_at" IS NOT NULL AND "realized_at" IS NULL)
   OR "plan_status" = 'realised';
--> statement-breakpoint
-- Egg breakdown lines: {"colour": …} becomes {"color": …}.
UPDATE "egg_logs" SET
  "breakdown" = (
    SELECT jsonb_agg(
      CASE WHEN line ? 'colour'
        THEN (line - 'colour') || jsonb_build_object('color', line -> 'colour')
        ELSE line END
      ORDER BY ord)
    FROM jsonb_array_elements("breakdown") WITH ORDINALITY AS t(line, ord)
  ),
  "updated_at" = now()
WHERE jsonb_typeof("breakdown") = 'array'
  AND EXISTS (SELECT 1 FROM jsonb_array_elements("breakdown") AS l(line) WHERE line ? 'colour');
--> statement-breakpoint
-- The color pickers now offer "Gray"; a color already written "Grey" says the
-- same thing the American way.
UPDATE "animals" SET "color" = regexp_replace(regexp_replace("color", '\mGrey\M', 'Gray', 'g'), '\mgrey\M', 'gray', 'g'), "updated_at" = now()
WHERE "color" ~* '\mgrey\M';
--> statement-breakpoint
UPDATE "cattle_profiles" SET "color" = regexp_replace(regexp_replace("color", '\mGrey\M', 'Gray', 'g'), '\mgrey\M', 'gray', 'g'), "updated_at" = now()
WHERE "color" ~* '\mgrey\M';
--> statement-breakpoint
UPDATE "external_animals" SET "color" = regexp_replace(regexp_replace("color", '\mGrey\M', 'Gray', 'g'), '\mgrey\M', 'gray', 'g'), "updated_at" = now()
WHERE "color" ~* '\mgrey\M';
