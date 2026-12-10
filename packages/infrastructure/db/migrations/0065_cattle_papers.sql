-- Herd papers the old records carried that the cattle profile had no home for
-- (docs/herd-records-mapping.md).
--
-- Every column is nullable and a fallback: a calf born here already has her
-- embryo transfer on her breeding record and her birth weight on her calving
-- record, and those win. These columns hold the same facts for animals bought
-- in, whose papers and history were never entered here. No existing row changes.

ALTER TABLE "cattle_profiles" ADD COLUMN IF NOT EXISTS "structure" jsonb;--> statement-breakpoint
ALTER TABLE "cattle_profiles" ADD COLUMN IF NOT EXISTS "embryo" boolean;--> statement-breakpoint
ALTER TABLE "cattle_profiles" ADD COLUMN IF NOT EXISTS "embryo_transfer_on" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cattle_profiles" ADD COLUMN IF NOT EXISTS "birth_weight_lb" double precision;
