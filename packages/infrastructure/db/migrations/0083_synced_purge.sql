-- "Delete for good" from Trash, synced (spec §4.5; Trash defect in the
-- 2026-12-05 test results, decided by Eli 2026-12-13).
--
-- Purging a record removes its row on the server. Each purge leaves a note
-- here, pulled by every device by (updated_at, id) like any entity, so a
-- device that holds the record drops it too, and an edit queued on a phone
-- before the purge cannot bring the record back when it is finally pushed.

CREATE TABLE IF NOT EXISTS "sync_purges" (
	"id" text PRIMARY KEY NOT NULL,
	"property_id" text NOT NULL,
	"entity" text NOT NULL,
	"record_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sync_purges_property_updated_idx" ON "sync_purges" USING btree ("property_id","updated_at","id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sync_purges_record_idx" ON "sync_purges" USING btree ("entity","record_id");
