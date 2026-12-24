# Moving the database from Neon to Supabase (plan and rehearsal)

Status: rehearsal only. Production still runs on Neon.

- Target: schema `galaxyfarm` inside Hive's Supabase project, reached with its own login role
  (`alter role ... set search_path = galaxyfarm`), kept off the public API.
- The app speaks plain Postgres (postgres.js, `prepare: false`, one connection per function),
  so only `DATABASE_URL` changes.
- Copy method: build the tables from the source catalog, load rows with dblink and
  `jsonb_populate_record`, then compare row counts and an md5 of every row per table.
  The full copy takes about 16 seconds (122 tables, about 34,600 rows).
- This PR exists so Netlify builds a deploy preview that runs the app against the rehearsal
  copy (deploy-preview `DATABASE_URL`). Close it without merging when the rehearsal is done.
