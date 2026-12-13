import { cronKey } from "../../lib/cron-auth";

/**
 * Every three hours, ask the site to read the forecast (`/api/cron/weather`):
 * the calving watch, the garden's planting windows and frost warnings. The
 * work is in the route; this only keeps time. The route is safe to call twice,
 * so an outside scheduler calling it as well does no harm.
 */
export default async function weather(): Promise<Response> {
  const key = cronKey();
  const site = process.env["URL"];
  if (key === undefined || site === undefined) {
    console.error("[weather] AUTH_SECRET or URL is not set");
    return new Response("Not configured", { status: 500 });
  }
  const response = await fetch(`${site}/api/cron/weather`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) console.error("[weather]", response.status, await response.text());
  return new Response(null, { status: response.ok ? 204 : 502 });
}

export const config = { schedule: "20 */3 * * *" };
