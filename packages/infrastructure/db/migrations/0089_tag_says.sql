-- What the ear tag literally says, apart from her number and what we call
-- her, and her registered name with herd prefix (Eli, 2026-12-16).
ALTER TABLE "animals" ADD COLUMN IF NOT EXISTS "tag_says" text;
ALTER TABLE "animals" ADD COLUMN IF NOT EXISTS "registered_name" text;
