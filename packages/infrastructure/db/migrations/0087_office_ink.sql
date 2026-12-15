-- The ink on the office whiteboard: what is drawn on it with a stylus. One row
-- a property (the row's id is the property's id), every stroke in a unit square.
CREATE TABLE IF NOT EXISTS "office_ink" (
	"id" text PRIMARY KEY NOT NULL,
	"property_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"deleted_reason" text,
	"strokes" jsonb DEFAULT '[]'::jsonb NOT NULL
);
