-- Pet health (design requirements 2026-12-10, build step 13; PETS-R3, R9,
-- R10).
--
-- What a worming dose is against (heartworm, flea and tick, intestinal), so a
-- flea chew no longer answers the heartworm reminder, and the heartworm test
-- result an exam can carry, which the dog's page warns on once it is over a
-- year old.
--
-- Both nullable: every health record already made reads as it did.

ALTER TABLE "health_records" ADD COLUMN IF NOT EXISTS "parasite" text;
ALTER TABLE "health_records" ADD COLUMN IF NOT EXISTS "heartworm_test" text;
