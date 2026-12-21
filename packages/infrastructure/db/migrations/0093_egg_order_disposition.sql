-- A filled egg order remembers the "sold" egg entry that took its eggs out of
-- the basket, so putting the order back can give them back.
--
-- One new nullable column: nothing existing is rewritten.

ALTER TABLE "egg_orders" ADD COLUMN IF NOT EXISTS "disposition_id" text;
