-- The scales under the semen tanks.
--
-- One row per tank on a load cell. An ESP32 weighs the tank every few
-- seconds, takes a 5-minute median and posts it to the server over WiFi with
-- the key it was given; the server turns weights into "runs low in about N
-- days" (packages/modules/cattle/src/domain/tank-scale.ts).
--
-- Server-only, like reminder_sends: no screen syncs it and no barn device
-- should hold a key hash. Nothing here changes an existing table.
--
-- `state` is the small running picture the rules need (recent calm weights,
-- hourly means since the last refill, refill events), so no per-report row is
-- written and the table does not grow with time.

CREATE TABLE IF NOT EXISTS "tank_scales" (
	"id" text PRIMARY KEY NOT NULL,
	"property_id" text NOT NULL,
	"tank" text,
	"key_hash" text NOT NULL,
	"capacity_liters" double precision NOT NULL,
	"zero_raw" double precision,
	"counts_per_kg" double precision,
	"full_total_kg" double precision,
	"dry_kg" double precision,
	"min_ln2_kg" double precision,
	"state" jsonb NOT NULL,
	"alert_ledger" jsonb NOT NULL,
	"last_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"retired_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tank_scales_key_hash_idx" ON "tank_scales" USING btree ("key_hash");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tank_scales_property_idx" ON "tank_scales" USING btree ("property_id");
