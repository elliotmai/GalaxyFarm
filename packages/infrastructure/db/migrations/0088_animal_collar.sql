-- A dog's collar color (Eli, 2026-12-16: "dogs have collars"). Dogs only,
-- enforced by the animal schema; null on every other animal.
ALTER TABLE "animals" ADD COLUMN IF NOT EXISTS "collar_color" text;
