-- Equipment day (design requirements 2026-12-10, build step 15; EQUIP-R15,
-- R16, R17, R26).
--
-- A machine says what is wrong while it is down, who sells it and who fixes
-- it, where it stands (the chute in the tub and chute), and what its pre-use
-- check asks. A service-log entry says whether it was a service, a repair or a
-- check; a repair carries its symptom, the day it was fixed and who fixed it;
-- a check carries who ticked it; a repair opened by a failed check names it.
--
-- All nullable: every machine and entry already made reads as it did, and an
-- entry with no kind is a service.

ALTER TABLE "equipment" ADD COLUMN IF NOT EXISTS "down_reason" text;
ALTER TABLE "equipment" ADD COLUMN IF NOT EXISTS "dealer_id" text;
ALTER TABLE "equipment" ADD COLUMN IF NOT EXISTS "mechanic_id" text;
ALTER TABLE "equipment" ADD COLUMN IF NOT EXISTS "zone_id" text;
ALTER TABLE "equipment" ADD COLUMN IF NOT EXISTS "checklist" text[];

ALTER TABLE "maintenance_logs" ADD COLUMN IF NOT EXISTS "kind" text;
ALTER TABLE "maintenance_logs" ADD COLUMN IF NOT EXISTS "symptom" text;
ALTER TABLE "maintenance_logs" ADD COLUMN IF NOT EXISTS "fixed_on" timestamp with time zone;
ALTER TABLE "maintenance_logs" ADD COLUMN IF NOT EXISTS "contact_id" text;
ALTER TABLE "maintenance_logs" ADD COLUMN IF NOT EXISTS "done_by" text;
ALTER TABLE "maintenance_logs" ADD COLUMN IF NOT EXISTS "check_id" text;
