-- How a customer's animal is called (Eli, 2026-12-03).
--
-- What the farm calls her when it is not what her owner does ("Philly",
-- though her owner's tag says Paisley), whether she is horned, polled or
-- dehorned, and which of her pieces make her name in lists and records
-- ("Edwin's Green 75", "Horned Brahman"). No pieces means the default: her
-- tag color and number.
--
-- New nullable columns only: nothing existing is rewritten.

ALTER TABLE "animals" ADD COLUMN IF NOT EXISTS "call_name" text;
--> statement-breakpoint
ALTER TABLE "animals" ADD COLUMN IF NOT EXISTS "name_parts" text[];
--> statement-breakpoint
ALTER TABLE "animals" ADD COLUMN IF NOT EXISTS "horns" text;
