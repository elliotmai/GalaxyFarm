-- The state a customer's cattle come from (AI-R23; requirements 2026-12-10,
-- Q7: "yes", customers' cows cross state lines). Two letters, like the farm's
-- own state and a sale's destination, so a drop-off from another state can say
-- what the trip needs.

ALTER TABLE "contacts" ADD COLUMN IF NOT EXISTS "state" text;
