# Dev, sandbox and preview environments

Every non-production Netlify build (dev, sandbox, deploy previews, `netlify dev`)
has its own settings so it can never touch the real farm.

| Setting | Production | dev / sandbox / previews |
| --- | --- | --- |
| `DATABASE_URL` | Neon main branch | Neon branch `dev`, a copy of production |
| `DEV_DATABASE_HOST` | unset | Neon dev endpoint host (build guard) |
| `RESEND_API_KEY` | real key | empty, so no email is sent |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | real keys | empty, so no files are read or written |
| `BREEDER_NTFY_TOPIC` | real topic | empty, so no phone alerts |
| `KITCHENHUB_TOKEN` | real token | empty, so eggs are not sent on |
| `AUTH_SECRET` | production secret | separate dev secret |
| `HIVE_NOTIFY_KEY`, `HIVE_COOP_DATABASE_URL` | production only | unset |

Scheduled functions (weather, heat check, reminders) only run on the production
deploy, so dev never runs them.

## Migrations

- Push to `dev`: Netlify's build runs `apps/web/scripts/migrate-dev-deploy.mjs`,
  which applies pending migrations to the dev database. It only runs in a
  `branch-deploy` build and only when `DEV_DATABASE_HOST` matches the host in
  `DATABASE_URL`; otherwise it skips.
- Push to `main`: the CI `migrate` job applies them to production, as before.
- Deploy previews never migrate anything.

## Refreshing dev from production

In the Neon console (project `empty-pine-88028893`), reset branch `dev` from its
parent. That also resets the branch password, so copy the new connection string
into the Netlify `DATABASE_URL` for the branch-deploy, deploy-preview and dev
contexts. Never write to the production branch from dev tooling.
