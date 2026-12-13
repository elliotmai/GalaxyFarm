-- A sitter's emergency spending limit (design requirements 2026-12-10, build
-- step 4; PETS-R26).
--
-- What a sitter may spend at the vet without ringing the owner first, in
-- whole cents, on the guide they read. Null on every guide until an owner
-- sets one: no figure is suggested, and a guide without it says nothing
-- about money.

ALTER TABLE "care_guides" ADD COLUMN IF NOT EXISTS "emergency_limit" jsonb;
