-- The customer portal (spec §5.7): people sign themselves up, and ask for
-- service from the portal.
--
-- `users.phone` holds the phone a customer gave at sign-up, so the farm can
-- tell which owner they are before linking them to a contact. Until that
-- link is made (`users.contact_id`), a self-made customer account sees no
-- cattle at all.
--
-- `service_requests` holds what a customer asks for (breeding, boarding or
-- anything else) and the farm's answer. Server-only, never synced.
--
-- One new nullable column and one new table: nothing existing is rewritten.

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "phone" text;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "service_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"property_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"deleted_reason" text,
	"user_id" text NOT NULL,
	"contact_id" text NOT NULL,
	"kind" text NOT NULL,
	"head_count" integer NOT NULL,
	"preferred_on" timestamp with time zone,
	"notes" text,
	"status" text NOT NULL,
	"decided_on" timestamp with time zone,
	"reply" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "service_requests_property_idx" ON "service_requests" USING btree ("property_id","created_at");
