-- Sales we are going to and the lots in them (Eli, 2026-12-20).
--
-- A sale is one catalog; a lot is one entry in it. The catalog half (name,
-- pedigree, papers, description) and Eli's half (verdict, ratings, notes, max
-- bid) and the day's result (price, buyer) sit on the lot side by side, so a
-- refreshed catalog never touches a rating.
--
-- Two new tables and nothing else: no existing row changes.

CREATE TABLE IF NOT EXISTS "cattle_sales" (
  "id" text PRIMARY KEY NOT NULL,
  "property_id" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone NOT NULL,
  "deleted_at" timestamp with time zone,
  "deleted_by" text,
  "deleted_reason" text,
  "name" text NOT NULL,
  "sale_date" timestamp with time zone,
  "venue" text,
  "seller" text,
  "status" text NOT NULL,
  "source_url" text,
  "notes" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "cattle_sales_property_idx" ON "cattle_sales" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "cattle_sales_sync_cursor_idx" ON "cattle_sales" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "cattle_sales_live_idx" ON "cattle_sales" USING btree ("property_id") WHERE "cattle_sales"."deleted_at" is null;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sale_lots" (
  "id" text PRIMARY KEY NOT NULL,
  "property_id" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone NOT NULL,
  "deleted_at" timestamp with time zone,
  "deleted_by" text,
  "deleted_reason" text,
  "sale_id" text NOT NULL,
  "lot_number" text NOT NULL,
  "name" text NOT NULL,
  "section" text,
  "breed" text,
  "breed_share" double precision,
  "sex" text NOT NULL,
  "color" text,
  "birth_date" timestamp with time zone,
  "registration" text,
  "tattoo" text,
  "sire" text,
  "dam" text,
  "bred_status" text,
  "bred_to" text,
  "ai_date" timestamp with time zone,
  "months_along" double precision,
  "description" text,
  "catalog_notes" text,
  "pedigree" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "links" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "verdict" text NOT NULL,
  "rating" integer,
  "rating_catalog" integer,
  "rating_pens" integer,
  "rating_ring" integer,
  "max_bid" jsonb,
  "notes" text,
  "result" text,
  "sold_price" jsonb,
  "buyer" text,
  "bought" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sale_lots_property_idx" ON "sale_lots" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sale_lots_sync_cursor_idx" ON "sale_lots" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sale_lots_live_idx" ON "sale_lots" USING btree ("property_id") WHERE "sale_lots"."deleted_at" is null;
