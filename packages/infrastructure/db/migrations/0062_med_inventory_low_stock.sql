-- Medicine low-stock line: the amount, in the bottle's own unit, at or below
-- which the fridge flags a bottle as low (as cattle semen does with
-- reorder_threshold).
--
-- Additive, like every migration here: a nullable column, so no existing
-- bottle gets a line and none is flagged until somebody sets one.

ALTER TABLE "med_inventory" ADD COLUMN IF NOT EXISTS "low_stock_at" double precision;
