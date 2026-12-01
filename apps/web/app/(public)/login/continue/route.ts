import { NextResponse, type NextRequest } from "next/server";

import { auth } from "@/lib/auth";
import { landingAfterSignIn } from "@/lib/surface-access";

/**
 * The step between signing in and arriving (spec §4.3).
 *
 * The sign-in form only knows where the visitor was headed, not who they
 * turned out to be, so it hands off here and the server — which can read the
 * new session — picks the landing. That is what keeps an owner who followed
 * the sign-up page's "Already have an account?" link from landing in the
 * customer portal and concluding the app signed them in as a customer.
 */
export async function GET(request: NextRequest) {
  const requested = request.nextUrl.searchParams.get("next") ?? "/admin";
  // Only a path on this site, as the login page insists too.
  const next = requested.startsWith("/") && !requested.startsWith("//") ? requested : "/admin";

  const session = await auth();
  const role = session?.actor?.role;
  const landing =
    role === undefined ? `/login?next=${encodeURIComponent(next)}` : landingAfterSignIn(role, next);
  return NextResponse.redirect(new URL(landing, request.nextUrl));
}
