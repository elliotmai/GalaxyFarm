import { eq } from "drizzle-orm";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";

import { systemClock, type Actor, type Ulid } from "@galaxy-farm/core";
import { signIn as verifyCredentials } from "@galaxy-farm/infra-auth";
import { users } from "@galaxy-farm/infra-db";

import { reviveActor } from "@/lib/actor";
import {
  SIGN_IN_LIMIT,
  callerKey,
  clearFailures,
  countFailure,
  isLimited,
} from "@/lib/attempt-limit";
import { authConfig } from "@/lib/auth.config";
import { authenticateBreeder } from "@/lib/breeder-store";
import { credentialStore, database, userFromRow } from "@/lib/credential-store";
import { authenticateDevice, findDevice, isDeleted, isRevoked } from "@/lib/device-store";
import { kioskBoardFor } from "@/lib/kiosk-boards";
import { hiveSignIn } from "@/lib/hive-sign-in";

/**
 * Auth.js, over our own users table (spec §4.3).
 *
 * This file loads only in the Node runtime — the credentials provider hashes
 * with scrypt. The middleware uses `auth.config.ts`, which carries the same
 * callbacks and no providers.
 *
 * JWT sessions rather than database sessions. A credentials provider cannot
 * use database sessions anyway, and stateless is the right shape here: every
 * read comes from the device's local store (§4.2), so a session lookup per
 * request would add a Neon round trip to pages that otherwise touch the
 * database not at all.
 *
 * The token carries only what a capability check needs — id, role, property,
 * access window. Not the name, not the email, and certainly not the hash: a
 * JWT is signed, not secret, and whoever holds the cookie can read it.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,

  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(raw, request) {
        const email = typeof raw?.["email"] === "string" ? raw["email"] : "";
        const password = typeof raw?.["password"] === "string" ? raw["password"] : "";
        if (email === "" || password === "") return null;

        // Keyed on the address and the email together, so guessing is slowed
        // without letting a stranger lock the owner out by mistyping on purpose.
        const limitKey = `login:${callerKey(request.headers)}:${email.trim().toLowerCase()}`;
        if (isLimited(limitKey, SIGN_IN_LIMIT)) return null;

        const result = await verifyCredentials(
          credentialStore(),
          { email, password },
          systemClock(),
        );

        // Null for every failure, so the responses stay indistinguishable all
        // the way out to the browser — the property `signIn` went to some
        // trouble to establish.
        if (!result.ok) {
          countFailure(limitKey, SIGN_IN_LIMIT);
          return null;
        }
        // crud-guard: allow-unconfirmed — forgets an in-memory failure count, not a record
        clearFailures(limitKey);

        return {
          id: result.actor.id,
          name: result.user.name,
          email: result.user.email,
          role: result.actor.role,
          propertyId: result.actor.propertyId,
          accessFrom: result.actor.accessWindow?.from.toISOString() ?? null,
          accessTo: result.actor.accessWindow?.to.toISOString() ?? null,
        } as never;
      },
    }),

    /**
     * A person signed in to Hive (spec §4.3, "From Hive, as a person"): the
     * login page gets a two-minute pass from Hive — from Hive's frame, or by
     * a quick top-level step through Hive — and trades it here. Same people
     * and same session as the password provider; every refusal is `null`.
     */
    Credentials({
      id: "hive-pass",
      name: "Hive",
      credentials: { pass: { label: "Hive pass", type: "text" } },
      async authorize(raw) {
        const pass = typeof raw?.["pass"] === "string" ? raw["pass"] : "";
        if (pass === "") return null;
        const user = await hiveSignIn(pass, systemClock().now());
        return (user ?? null) as never;
      },
    }),

    /**
     * A barn screen, not a person (spec §4.4).
     *
     * Separate provider id rather than a branch inside the one above: the two
     * have nothing in common past "a Credentials provider" — no email, no
     * password, no decoy-hash timing (the token is 256 bits of CSPRNG, so the
     * database lookup by its hash *is* the check; see `pairing.ts`), and no
     * access window. Every failure still returns `null` and nothing more, the
     * same contract the pair form already has to honor.
     */
    Credentials({
      id: "kiosk-device",
      name: "Kiosk device",
      credentials: { token: { label: "Device token", type: "text" } },
      async authorize(raw) {
        const token = typeof raw?.["token"] === "string" ? raw["token"] : "";
        if (token === "") return null;

        const device = await authenticateDevice(token, systemClock().now());
        if (device === undefined) return null;

        return {
          id: device.id,
          name: device.name,
          role: "kiosk",
          propertyId: device.propertyId,
          deviceId: device.id,
        } as never;
      },
    }),

    /**
     * The breeding group's breeder, from his link (spec §5.2). Not in the
     * household and not an account: the token in the link is the check, like
     * a paired barn screen's, and it reaches `/breeder` and nothing else.
     */
    Credentials({
      id: "breeder-link",
      name: "Breeder link",
      credentials: { token: { label: "Link token", type: "text" } },
      async authorize(raw) {
        const token = typeof raw?.["token"] === "string" ? raw["token"] : "";
        if (token === "") return null;

        const link = await authenticateBreeder(token, systemClock().now());
        if (link === undefined) return null;

        return {
          id: link.id,
          name: link.name,
          role: "breeder",
          propertyId: link.propertyId,
          breederLinkId: link.id,
        } as never;
      },
    }),
  ],
});

/**
 * The actor for the current request, or undefined when nobody is signed in.
 *
 * Route handlers take the property from here and never from the payload —
 * which is what stops one property writing into another (§4.2).
 */
export async function currentActor(): Promise<Actor | undefined> {
  const session = await auth();
  if (session?.actor === undefined) return undefined;
  return recheckPerson(reviveActor(session.actor));
}

/**
 * A person's sign-in lasts as long as the cookie, so who they are is looked up
 * again here: a person switched off or deleted since they signed in is refused,
 * and a changed role or sitter window takes effect on the next request instead
 * of in ten years. A paired screen is checked the same way (`recheckDevice`);
 * breeder links re-check their own row.
 *
 * Fails open: a row that cannot be read keeps the signed-in actor, since a
 * database hiccup should not sign the whole farm out mid-chore. A person with
 * no row at all (a household pass) is left as signed in.
 */
async function recheckPerson(actor: Actor): Promise<Actor | undefined> {
  if (actor.breederLinkId !== undefined) return actor;
  if (actor.deviceId !== undefined) return recheckDevice(actor, actor.deviceId);
  const now = Date.now();
  const held = RECHECKED.get(actor.id);
  const user = held !== undefined && held.until > now ? held.user : await readPerson(actor.id);
  if (held === undefined || held.until <= now) {
    RECHECKED.set(actor.id, { until: now + RECHECK_TTL_MS, user });
  }
  if (user === "unknown") return actor;
  if (user === undefined) return undefined;
  const { accessWindow: _old, ...rest } = actor;
  return {
    ...rest,
    role: user.role,
    ...(user.accessFrom !== undefined && user.accessTo !== undefined
      ? { accessWindow: { from: user.accessFrom, to: user.accessTo } }
      : {}),
  };
}

/** How long one server instance trusts a look-up: a switch-off lands within this. */
const RECHECK_TTL_MS = 20_000;
/** A look-up must not slow every page when the database is slow or away. */
const RECHECK_TIMEOUT_MS = 1_500;
const RECHECKED = new Map<
  string,
  { until: number; user: ReturnType<typeof userFromRow> | undefined | "unknown" }
>();

/**
 * A paired screen records everything a member can (the owner, 2026-12-14), so
 * a screen unpaired or deleted in Settings is refused here, on every page,
 * server action and route, and not only on the kiosk's own writes and the
 * pull. A screen locked to one board comes back `boardLocked`, which keeps
 * its board's taps and takes away the general writes, wherever they are asked
 * for. Held briefly like a person's look-up. A device that cannot be read in
 * time stays signed in, so a slow database does not unpair the barn, but
 * `boardLocked` until it can be read: the wider writes wait for the answer.
 */
async function recheckDevice(actor: Actor, deviceId: string): Promise<Actor | undefined> {
  const now = Date.now();
  const held = DEVICES_RECHECKED.get(deviceId);
  const standing =
    held !== undefined && held.until > now ? held.standing : await readDevice(actor, deviceId);
  if (held === undefined || held.until <= now) {
    DEVICES_RECHECKED.set(deviceId, { until: now + RECHECK_TTL_MS, standing });
  }
  if (standing === "gone") return undefined;
  return standing === "open" ? actor : { ...actor, boardLocked: true };
}

/** "open" for a live unlocked screen, "locked" for a locked or unreadable one, "gone" when unpaired. */
type DeviceStanding = "open" | "locked" | "gone";

const DEVICES_RECHECKED = new Map<string, { until: number; standing: DeviceStanding }>();

async function readDevice(actor: Actor, deviceId: string): Promise<DeviceStanding> {
  try {
    const device = await Promise.race([
      findDevice(deviceId as Ulid),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("recheck timed out")), RECHECK_TIMEOUT_MS),
      ),
    ]);
    if (
      device === undefined ||
      device.propertyId !== actor.propertyId ||
      isRevoked(device) ||
      isDeleted(device)
    ) {
      return "gone";
    }
    return kioskBoardFor(device.lockedToBoard) === undefined ? "open" : "locked";
  } catch {
    return "locked";
  }
}

/** The person's row; undefined when they are off or deleted; "unknown" when it cannot be read in time. */
async function readPerson(
  id: string,
): Promise<ReturnType<typeof userFromRow> | undefined | "unknown"> {
  try {
    const read = database().select().from(users).where(eq(users.id, id)).limit(1);
    const [row] = await Promise.race([
      read,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("recheck timed out")), RECHECK_TIMEOUT_MS),
      ),
    ]);
    if (row === undefined) return "unknown";
    const user = userFromRow(row);
    return !user.active || user.deletedAt !== undefined ? undefined : user;
  } catch {
    return "unknown";
  }
}
