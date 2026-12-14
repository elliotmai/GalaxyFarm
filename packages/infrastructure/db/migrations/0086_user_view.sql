-- Each person's saved Simple or Full view (design requirements 2026-12-10,
-- section 1: "each person has a saved Simple or Full setting, and it sets
-- their view"). It was a cookie on one device; on the person's row it follows
-- them to a second phone or the office tablet. Null is Full.

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "view" text;
