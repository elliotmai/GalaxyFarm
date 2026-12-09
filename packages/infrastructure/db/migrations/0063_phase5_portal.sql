-- Phase 5 portal (Eli, 2026-12-07): the request's chosen service, the
-- landing page's words on BrandingConfig, and signed customer forms.
--
-- Additive only, like every migration here: nullable columns on two existing
-- tables, and one new table that old code never reads.

-- The drop-off service a customer picked on the request form (decision 60).
-- Null for boarding and other asks, and for asks made before this column.
ALTER TABLE "service_requests" ADD COLUMN IF NOT EXISTS "service" text;
--> statement-breakpoint

-- The landing page's words, set in settings. Null means the built-in text.
ALTER TABLE "branding_configs" ADD COLUMN IF NOT EXISTS "landing_region" text;
--> statement-breakpoint
ALTER TABLE "branding_configs" ADD COLUMN IF NOT EXISTS "landing_headline" text;
--> statement-breakpoint
ALTER TABLE "branding_configs" ADD COLUMN IF NOT EXISTS "landing_summary" text;
--> statement-breakpoint
ALTER TABLE "branding_configs" ADD COLUMN IF NOT EXISTS "landing_location" text;
--> statement-breakpoint

-- Forms a customer signed on /account/forms. Immutable once signed.
CREATE TABLE IF NOT EXISTS "form_submissions" (
  "id" text PRIMARY KEY NOT NULL,
  "property_id" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone NOT NULL,
  "deleted_at" timestamp with time zone,
  "deleted_by" text,
  "deleted_reason" text,
  "contact_id" text NOT NULL,
  "user_id" text NOT NULL,
  "form_id" text NOT NULL,
  "form_version" integer NOT NULL,
  "signed_name" text NOT NULL,
  "acknowledgements" jsonb NOT NULL,
  "signed_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "form_submissions_contact_idx" ON "form_submissions" USING btree ("property_id","contact_id");
