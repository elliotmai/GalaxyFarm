-- Meat-bird batches (design requirements 2026-12-10, build step 6a;
-- POULTRY-R15, POULTRY-R16, POULTRY-R17).
--
-- One row for a whole batch: the chick order, the day they arrive, the day
-- they leave the brooder, the processing day and the processor, the counts,
-- and the live and dressed weight of the batch in pounds. The three costs are
-- whole cents. Yield and cost per bird are worked out when read, so neither
-- has a column.
--
-- A new table and nothing else: no existing row changes.

CREATE TABLE IF NOT EXISTS "meat_batches" (
  "id" text PRIMARY KEY NOT NULL,
  "property_id" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone NOT NULL,
  "deleted_at" timestamp with time zone,
  "deleted_by" text,
  "deleted_reason" text,
  "name" text NOT NULL,
  "breed" text,
  "source" text,
  "ordered_on" timestamp with time zone,
  "ordered" integer NOT NULL,
  "arrived_on" timestamp with time zone,
  "received" integer,
  "dead_on_arrival" integer,
  "moved_out_on" timestamp with time zone,
  "grow_weeks" integer,
  "process_on" timestamp with time zone,
  "processor_id" text,
  "processed" integer,
  "live_weight_lb" double precision,
  "dressed_weight_lb" double precision,
  "chick_cost" jsonb,
  "feed_cost" jsonb,
  "processing_cost" jsonb,
  "notes" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "meat_batches_property_idx" ON "meat_batches" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "meat_batches_sync_cursor_idx" ON "meat_batches" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "meat_batches_live_idx" ON "meat_batches" USING btree ("property_id") WHERE "meat_batches"."deleted_at" is null;
