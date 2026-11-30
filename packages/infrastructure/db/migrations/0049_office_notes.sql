-- The office whiteboard: notes written on the ZNT office screen and the ZNT page.
CREATE TABLE IF NOT EXISTS "office_notes" (
	"id" text PRIMARY KEY NOT NULL,
	"property_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"deleted_reason" text,
	"body" text NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"by_name" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "office_notes_property_idx" ON "office_notes" USING btree ("property_id","created_at");
