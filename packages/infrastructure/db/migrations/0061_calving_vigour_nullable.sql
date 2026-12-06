-- Calvings were refused after 0056 (found 2026-12-05): that migration added
-- `vigor` and left the old `vigour` column NOT NULL, while the app writes only
-- `vigor`. Every insert failed the old constraint.
--
-- Additive, like every migration here: the old column stays, it just stops
-- being required.

ALTER TABLE "calving_records" ALTER COLUMN "vigour" DROP NOT NULL;
