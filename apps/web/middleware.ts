import NextAuth from "next-auth";
import { NextResponse } from "next/server";

import { authConfig } from "@/lib/auth.config";
import { homeSurfaceFor, mayReachSurface, surfaceOf } from "@/lib/surface-access";
import { savedView, VIEW_COOKIE } from "@/lib/view-setting";

/**
 * Surface routing (spec §4.3).
 *
 * A gate on which app you can load, not on what you may do inside it. The
 * second question is answered by capabilities in the application layer, where
 * §4.3 puts it — a route somebody cannot reach is no substitute for a record
 * they cannot touch, and treating it as one puts the permission model in the
 * router.
 *
 * Built from `authConfig` rather than from `auth.ts`: middleware runs on the
 * Edge runtime, and the credentials provider needs `node:crypto`. Reading a
 * role off an already-signed token needs neither.
 */
const { auth } = NextAuth(authConfig);

export default auth((request) => {
  const { pathname } = request.nextUrl;

  // The breeder's link reaches his page and nothing else. His page works
  // through server actions, so no API route is his: without this, sync pull
  // (which turns away only customers) and the session-only routes would hand
  // a link holder the whole farm.
  if (pathname.startsWith("/api/")) {
    if (request.auth?.actor?.role === "breeder" && !pathname.startsWith("/api/auth/")) {
      return NextResponse.json({ error: "Not available on a breeder's link" }, { status: 403 });
    }
    return NextResponse.next();
  }

  const surface = surfaceOf(pathname);
  if (surface === undefined) return NextResponse.next();

  // The one page inside a gated surface a signed-out visitor has to reach:
  // pairing a fresh screen *is* how it gets a session, so gating the page
  // that grants one would be a lock with the key on the wrong side of it
  // (spec §4.4). Nothing here is sensitive — it is a form and a code that
  // expires in `PAIRING_TTL_MINUTES` either way.
  if (request.nextUrl.pathname === "/kiosk/pair") return NextResponse.next();
  // The same for the breeder's link: opening it is what signs him in.
  if (request.nextUrl.pathname === "/breeder/link") return NextResponse.next();

  const actor = request.auth?.actor;

  if (actor === undefined) {
    // A barn screen is never sent to `/login`. There is no account behind it
    // and nobody standing at it: a login form on a wall-mounted tablet is a
    // dead end that costs somebody a walk out with a fresh pairing code. It
    // goes to `/kiosk/pair` instead, which signs it straight back in from the
    // device token it holds (spec §4.4) and only asks for a code if that
    // token is genuinely no good any more.
    //
    // Except a kiosk page opened inside Hive (`from=hive`, the egg count after
    // a fridge-board tick): that is a person, and `/login` signs them in with
    // Hive. `as=person` keeps the login page from bouncing them to pairing.
    const fromHive = surface === "kiosk" && request.nextUrl.searchParams.get("from") === "hive";
    // The breeder has no password to type: back to his link page, which tells
    // him to open the link he was sent again.
    const destination =
      surface === "kiosk" && !fromHive
        ? "/kiosk/pair"
        : surface === "breeder"
          ? "/breeder/link"
          : "/login";

    // Carry where they were going, so getting a session lands them there
    // rather than on a dashboard they then navigate away from.
    const away = new URL(destination, request.nextUrl);
    // The query too: a shared link's tabs (`?tab=`) are part of where.
    away.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
    if (fromHive) away.searchParams.set("as", "person");
    return NextResponse.redirect(away);
  }

  if (!mayReachSurface(actor.role, surface)) {
    // Their own surface rather than a 403. Someone following a stale bookmark
    // is not doing anything wrong and has nothing to fix.
    return NextResponse.redirect(new URL(homeSurfaceFor(actor.role), request.nextUrl));
  }

  // Somebody who saved Simple gets the Simple view where Today would be
  // (design requirements 2026-12-10, question 1). Only Today: every other
  // address still opens, so the full app is never locked away from them.
  if (
    pathname === "/admin" &&
    (actor.role === "owner" || actor.role === "member") &&
    savedView(request.cookies.get(VIEW_COOKIE)?.value, actor.id) === "simple"
  ) {
    return NextResponse.redirect(new URL("/breeder", request.nextUrl));
  }

  return NextResponse.next();
});

/**
 * `/api/auth/*` is left out on purpose, and signing in and out depend on it.
 *
 * Wrapped in `auth(...)`, this middleware re-issues the session cookie of
 * whoever the request arrived as, on every response it touches. On Netlify
 * that cookie lands *after* the route's own: so the sign-out response cleared
 * the session and then put it straight back, and signing in as a second
 * person was overwritten by the first person's cookie. Eli, signed out of the
 * customer test account and signed in as himself, stayed the customer.
 *
 * Nothing in Auth.js's own routes needs this middleware anyway: the breeder
 * check above already lets `/api/auth/*` through.
 */
export const config = {
  matcher: [
    "/api/((?!auth/).*)",
    "/admin/:path*",
    "/account/:path*",
    "/sitter/:path*",
    "/kiosk/:path*",
    "/breeder/:path*",
  ],
};
