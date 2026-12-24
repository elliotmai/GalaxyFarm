import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { createDatabase, users } from "@galaxy-farm/infra-db";
import { and, asc, eq } from "drizzle-orm";
import { encode } from "next-auth/jwt";

/**
 * Live Canvas only (`.canvas/app.json`): somebody signed in on the dev data.
 *
 * The canvas runs `next dev` against the dev copy of the database, and its
 * agents have no password to type. This writes the session a real sign-in
 * would give the first owner there, as a cookie the canvas hands to the app.
 *
 * It opens nothing on the real site: the cookie is signed with `AUTH_SECRET`,
 * which the canvas makes up for itself, so no other server accepts it. The
 * token shape mirrors `authConfig.callbacks.jwt`, as `e2e/session.ts` does.
 */

/** Matches Auth.js's own default over plain http. Also the encryption salt. */
const SESSION_COOKIE = "authjs.session-token";

const url = process.env["DATABASE_URL"];
const secret = process.env["AUTH_SECRET"];
const folder = process.env["DATA_DIR"];
if (!url || !secret || !folder) {
  console.error("This is run by Live Canvas, which sets DATABASE_URL, AUTH_SECRET and DATA_DIR.");
  process.exit(1);
}

const { db, close } = createDatabase(url);
try {
  const [owner] = await db
    .select({ id: users.id, role: users.role, propertyId: users.propertyId })
    .from(users)
    .where(and(eq(users.role, "owner"), eq(users.active, true)))
    .orderBy(asc(users.createdAt))
    .limit(1);
  if (owner === undefined) {
    console.log("There is no owner in this database, so nobody is signed in.");
  } else {
    const token = await encode({
      secret,
      salt: SESSION_COOKIE,
      token: { sub: owner.id, role: owner.role, propertyId: owner.propertyId },
      maxAge: 7 * 24 * 60 * 60,
    });
    writeFileSync(join(folder, "cookies.json"), JSON.stringify({ [SESSION_COOKIE]: token }), {
      mode: 0o600,
    });
    console.log("Signed in as the first owner on the dev data.");
  }
} finally {
  await close();
}
