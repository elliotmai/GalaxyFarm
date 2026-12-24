// Applies pending database migrations while Netlify builds a BRANCH deploy
// (dev, sandbox), so the dev database keeps pace with the dev branch. It does
// nothing in any other build: production's migrations still run from CI on a
// push to main, and a pull request's unreviewed migrations never touch a
// database. Netlify sets CONTEXT to production, deploy-preview or branch-deploy.
//
// Refusing to run is the safe failure. The script only goes ahead when
// DEV_DATABASE_HOST (set next to DATABASE_URL in the branch-deploy context)
// names the very host DATABASE_URL points at, so a branch deploy that was left
// pointing at the farm's real database can never be migrated from here.
import { execFileSync } from "node:child_process";
import { console } from "node:console";
import process from "node:process";
import { URL } from "node:url";

const context = process.env.CONTEXT ?? "";
if (context !== "branch-deploy") {
  console.log(
    `migrate-dev-deploy: CONTEXT is "${context || "unset"}", not a branch deploy. Skipping.`,
  );
  process.exit(0);
}

const url = process.env.DATABASE_URL ?? "";
const guard = (process.env.DEV_DATABASE_HOST ?? "").trim();
let host = "";
try {
  host = new URL(url).hostname;
} catch {
  // handled below
}

if (url === "" || guard === "" || host === "" || !host.includes(guard)) {
  console.log(
    "migrate-dev-deploy: DEV_DATABASE_HOST does not match DATABASE_URL's host (or one is unset). Skipping, no migration run.",
  );
  process.exit(0);
}

console.log(`migrate-dev-deploy: applying pending migrations to ${host}`);
execFileSync("pnpm", ["--filter", "@galaxy-farm/infra-db", "db:migrate"], {
  stdio: "inherit",
  env: process.env,
});
