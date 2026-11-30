-- Ear tags (spec §5.1): a tag's colour, and a second tag for a cow that
-- carries two. Read across a pen by colour first, number second.
--
-- New nullable columns only: nothing existing is rewritten.

ALTER TABLE "animals" ADD COLUMN IF NOT EXISTS "tag_color" text;
--> statement-breakpoint
ALTER TABLE "animals" ADD COLUMN IF NOT EXISTS "second_tag" text;
--> statement-breakpoint
ALTER TABLE "animals" ADD COLUMN IF NOT EXISTS "second_tag_color" text;
