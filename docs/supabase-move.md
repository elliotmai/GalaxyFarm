# Database move: Neon to Supabase (2026-12-24)

Production runs on Postgres in Hive's Supabase project, schema `galaxyfarm`, reached with the
`galaxyfarm_app` login through the transaction pooler (port 6543). The login owns the schema
and its `search_path` is set on the role, so the app needs no connection options.

- Only `DATABASE_URL` (production context on Netlify) changed. The app speaks plain Postgres.
- The schema is not exposed through Supabase's public API: `anon` and `authenticated` have no access.
- Tables and data were copied with dblink and checked per table (row count and md5 of every row).
- Neon project `empty-pine-88028893` was left untouched as the fallback: its production role is
  set read-only, and branch `backup-before-supabase-move-2026-12-24` holds a snapshot.
- Undo: copy rows written after the move back to Neon, `alter role neondb_owner reset
  default_transaction_read_only` on Neon, set `DATABASE_URL` (production) back, redeploy.
- Dev, branch deploys and previews still use the Neon dev branch for now.
