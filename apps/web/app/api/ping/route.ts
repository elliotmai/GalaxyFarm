/**
 * /api/ping: answers, and nothing else.
 *
 * `RefreshOnOpen` asks here before it refreshes a screen, because a refresh
 * that cannot reach the server is turned into a full page load. The worker
 * never answers `/api/*` from a cache (`app/sw.ts`), so an answer from here
 * means the server is really there.
 */

export const dynamic = "force-dynamic";

export function GET(): Response {
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
