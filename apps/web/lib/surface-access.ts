import type { Role } from "@galaxy-farm/core";

/**
 * Which roles may reach which surface (spec §4.3).
 *
 * Separated from the middleware so it can be tested without a request, a
 * session, or a Next runtime. The table is the interesting part; the
 * middleware around it is plumbing.
 *
 * This is a **surface** gate, not a permission check. It stops a housesitter
 * from loading the admin app at all. What they may do once inside a surface is
 * decided by capabilities in the application layer (§4.3), because a route
 * they cannot load is not the same as a record they cannot touch.
 */

export const SURFACES = ["admin", "kiosk", "account", "sitter", "breeder"] as const;
export type Surface = (typeof SURFACES)[number];

const ACCESS: Readonly<Record<Surface, readonly Role[]>> = {
  // A paired barn screen too (the owner, 2026-12-14: it records everything,
  // with no login). Locked screens are turned back in the admin layout.
  admin: ["owner", "member", "kiosk"],
  kiosk: ["owner", "member", "kiosk"],
  account: ["owner", "customer"],
  sitter: ["owner", "member", "housesitter"],
  breeder: ["owner", "member", "breeder"],
};

/**
 * `owner` appears everywhere on purpose. Being unable to look at the customer
 * portal you are responsible for makes it impossible to answer "what does it
 * look like from their side", which is a question that gets asked constantly.
 */
export function mayReachSurface(role: Role, surface: Surface): boolean {
  return ACCESS[surface].includes(role);
}

export function surfaceOf(pathname: string): Surface | undefined {
  return SURFACES.find(
    (surface) => pathname === `/${surface}` || pathname.startsWith(`/${surface}/`),
  );
}

/**
 * Where to send someone who has landed somewhere they cannot be.
 *
 * Their own surface, not a 403. A housesitter who taps a stale bookmark should
 * arrive at the care guide, not at a wall — they are not doing anything wrong
 * and there is nothing for them to fix.
 */
export function homeSurfaceFor(role: Role): string {
  switch (role) {
    case "owner":
    case "member":
      return "/admin";
    case "kiosk":
      return "/kiosk";
    case "customer":
      return "/account";
    case "housesitter":
      return "/sitter";
    case "breeder":
      return "/breeder";
  }
}

/**
 * Where someone lands right after signing in, given where they were headed.
 *
 * Usually `next` itself. Two exceptions, both about the customer portal:
 *
 * - An owner sent toward `/account` — by the sign-up page's "Already have an
 *   account?" link, or a customer's link opened on the owner's phone — goes to
 *   their own home instead. An owner *may* look at the portal, but landing
 *   there straight from sign-in reads as "it signed me in as a customer".
 * - Anyone headed for a surface they cannot reach goes home rather than taking
 *   a second redirect through the middleware.
 *
 * A public path (`/`, `/book`) is left alone. The caller has already checked
 * `next` is a path on this site.
 */
export function landingAfterSignIn(role: Role, next: string): string {
  const surface = surfaceOf(next.split(/[?#]/)[0] ?? next);
  if (surface === undefined) return next;
  if (surface === "account" && role !== "customer") return homeSurfaceFor(role);
  return mayReachSurface(role, surface) ? next : homeSurfaceFor(role);
}
