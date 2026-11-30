-- Whose semen is in the tank (spec §5.2). ZNT keeps customers' straws as well
-- as its own; a null owner is the farm's own.
--
-- A new nullable column only: nothing existing is rewritten.

ALTER TABLE "semen_inventory" ADD COLUMN IF NOT EXISTS "owner_contact_id" text;
