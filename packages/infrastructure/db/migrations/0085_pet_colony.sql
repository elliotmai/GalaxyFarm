-- Barn cats and farm dogs (PETS-R19; the owner, 2026-12-10, "all default"):
-- a colony of barn cats is one record with a count, a farm dog can be marked
-- as working, and a dog or cat can say whether it is spayed or neutered.
-- All three are optional; a null fixed is "not known", not "intact".

ALTER TABLE "animals" ADD COLUMN IF NOT EXISTS "colony_count" integer;
--> statement-breakpoint
ALTER TABLE "animals" ADD COLUMN IF NOT EXISTS "working" boolean;
--> statement-breakpoint
ALTER TABLE "animals" ADD COLUMN IF NOT EXISTS "fixed" boolean;
