-- Egg orders carry a phone number so the farm can text the customer.
--
-- One new nullable column: older orders simply have none.

ALTER TABLE "egg_orders" ADD COLUMN IF NOT EXISTS "phone" text;
