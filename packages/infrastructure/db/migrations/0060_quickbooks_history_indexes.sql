-- Standard indexes for the QuickBooks history tables (0059 created the tables
-- with only their own lookup indexes). Indexes only, safe to re-run.

CREATE INDEX IF NOT EXISTS "qb_customer_links_property_idx" ON "qb_customer_links" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "qb_customer_links_sync_cursor_idx" ON "qb_customer_links" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "qb_customer_links_live_idx" ON "qb_customer_links" USING btree ("property_id") WHERE "qb_customer_links"."deleted_at" is null;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "herd_history_events_property_idx" ON "herd_history_events" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "herd_history_events_sync_cursor_idx" ON "herd_history_events" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "herd_history_events_live_idx" ON "herd_history_events" USING btree ("property_id") WHERE "herd_history_events"."deleted_at" is null;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "history_review_items_property_idx" ON "history_review_items" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "history_review_items_sync_cursor_idx" ON "history_review_items" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "history_review_items_live_idx" ON "history_review_items" USING btree ("property_id") WHERE "history_review_items"."deleted_at" is null;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "qb_import_rows_property_idx" ON "qb_import_rows" USING btree ("property_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "qb_import_rows_sync_cursor_idx" ON "qb_import_rows" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "qb_import_rows_live_idx" ON "qb_import_rows" USING btree ("property_id") WHERE "qb_import_rows"."deleted_at" is null;
