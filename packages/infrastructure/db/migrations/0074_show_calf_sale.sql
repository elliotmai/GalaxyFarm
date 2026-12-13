-- A show calf's sale (design requirements 2026-12-10, build step 3; SHOW-R12).
--
-- A customer's calf that leaves the program by being sold keeps the sale on
-- her enrollment: the price, the buyer as it was said, her last weight if one
-- was taken, and the withdrawal she was sold under with the reason. The sale
-- day is `ended_on`, the day her bill already stops. Null for every calf
-- that went home.

ALTER TABLE "program_enrollments" ADD COLUMN IF NOT EXISTS "sale" jsonb;
