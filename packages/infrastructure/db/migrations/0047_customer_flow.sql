-- The customer flow (spec §5.7): a customer signs up and lists their cattle,
-- the farm gets in touch before every group, then adds them to one.
--
-- `group_drop_offs` learns what the farm does for that owner's cows
-- (`service`: everything, they do CIDRs, they do CIDRs and Lutalyse, or the
-- farm breeds at their place on one day), whether an owner who puts the CIDRs
-- in pulls them too, the day and place of a breeding at their farm, and each
-- cow's plan for the group (`cows`: sire, semen source, calf at side).
--
-- `service_requests` become the customer's asks: when the farm got in touch,
-- and the group they were added to.
--
-- `customer_contacts` is the farm's log of getting in touch: who, how, when,
-- and a note the customer never sees. Server-only, never synced.
--
-- New nullable columns and one new table: nothing existing is rewritten.

ALTER TABLE "group_drop_offs" ADD COLUMN IF NOT EXISTS "service" text;
--> statement-breakpoint
ALTER TABLE "group_drop_offs" ADD COLUMN IF NOT EXISTS "owner_pulls_cidrs" boolean;
--> statement-breakpoint
ALTER TABLE "group_drop_offs" ADD COLUMN IF NOT EXISTS "breeding_on" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "group_drop_offs" ADD COLUMN IF NOT EXISTS "site" text;
--> statement-breakpoint
ALTER TABLE "group_drop_offs" ADD COLUMN IF NOT EXISTS "cows" jsonb;
--> statement-breakpoint
ALTER TABLE "service_requests" ADD COLUMN IF NOT EXISTS "contacted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "service_requests" ADD COLUMN IF NOT EXISTS "group_id" text;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "customer_contacts" (
	"id" text PRIMARY KEY NOT NULL,
	"property_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"deleted_reason" text,
	"contact_id" text NOT NULL,
	"request_id" text,
	"by_user_id" text NOT NULL,
	"method" text NOT NULL,
	"reached" boolean NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"note" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_contacts_owner_idx" ON "customer_contacts" USING btree ("property_id","contact_id","at");
