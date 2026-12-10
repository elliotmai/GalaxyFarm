import type { NextAuthConfig } from "next-auth";

import type { Actor, Role, Ulid } from "@galaxy-farm/core";

/**
 * The half of the Auth.js configuration that can run anywhere.
 *
 * Middleware runs on the Edge runtime, which has no `node:crypto` — and the
 * credentials provider hashes with scrypt, which is exactly that. Importing
 * the full configuration into the middleware fails the build with an
 * unhandled-scheme error that says nothing about why.
 *
 * So the providers live in `auth.ts`, which only ever loads in Node, and
 * everything the middleware actually needs — reading a role off an
 * already-signed token — lives here. The middleware never verifies a password;
 * it only asks who the cookie says you are.
 */

declare module "next-auth" {
  interface Session {
    actor: Actor;
  }
}

/**
 * Dev and sandbox only (Hive's docs/dev-hive.md). Their Hive frames this app from another site
 * (netlify.app is its own site), and a browser refuses Lax cookies in a cross-site frame, so the
 * session never sticks. With HIVE_FRAME_COOKIES=1 (set in this site's Branch deploys environment,
 * never production) the three Auth.js cookies are SameSite=None and Partitioned instead.
 */
const frameCookie = (name: string, httpOnly: boolean) => ({
  name,
  options: { httpOnly, sameSite: "none", path: "/", secure: true, partitioned: true } as const,
});
const frameCookies =
  process.env["HIVE_FRAME_COOKIES"] === "1"
    ? {
        cookies: {
          sessionToken: frameCookie("__Secure-authjs.session-token", true),
          callbackUrl: frameCookie("__Secure-authjs.callback-url", false),
          csrfToken: frameCookie("__Host-authjs.csrf-token", true),
        },
      }
    : {};

export const authConfig = {
  ...frameCookies,
  session: { strategy: "jwt", maxAge: 10 * 365 * 24 * 60 * 60 },
  jwt: { maxAge: 10 * 365 * 24 * 60 * 60 },
  pages: { signIn: "/login" },
  // Auth.js refuses to trust the Host header unless it is told to, and off
  // Vercel that refusal surfaces as an opaque `UntrustedHost` on the first
  // request the browser makes. This app is always served from a host we
  // control — Netlify now, a box in the barn later — so the header is the
  // right source for the callback URL.
  trustHost: true,
  // Filled in by `auth.ts`. Empty here is what keeps this file edge-safe.
  providers: [],

  callbacks: {
    jwt({ token, user }) {
      // `user` is set only on the sign-in pass; afterwards the token is
      // whatever was already there.
      if (user !== undefined) {
        const source = user as unknown as Record<string, unknown>;
        token["role"] = source["role"];
        token["propertyId"] = source["propertyId"];
        token["accessFrom"] = source["accessFrom"];
        token["accessTo"] = source["accessTo"];
        // Set only by the kiosk-device provider. Carried through so a
        // revoked screen can be told apart from the person who paired it.
        token["deviceId"] = source["deviceId"];
        // Set only by the breeder-link provider, so a revoked link is refused
        // on the next request rather than when the session runs out.
        token["breederLinkId"] = source["breederLinkId"];
      }
      return token;
    },

    session({ session, token }) {
      const from = token["accessFrom"];
      const to = token["accessTo"];
      const deviceId = token["deviceId"];
      const breederLinkId = token["breederLinkId"];

      session.actor = {
        id: token.sub as Ulid,
        role: token["role"] as Role,
        propertyId: token["propertyId"] as Ulid,
        ...(typeof from === "string" && typeof to === "string"
          ? { accessWindow: { from: new Date(from), to: new Date(to) } }
          : {}),
        ...(typeof deviceId === "string" ? { deviceId } : {}),
        ...(typeof breederLinkId === "string" ? { breederLinkId } : {}),
      };
      return session;
    },
  },
} satisfies NextAuthConfig;
