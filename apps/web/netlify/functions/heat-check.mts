import { cronKey } from "../../lib/cron-auth";

/**
 * Every fifteen minutes, ask the site to send any heat-check reminder that is
 * due (`/api/cron/heat-check`). The work is in the route, where the app's
 * database and notifiers live; this only keeps time.
 */
export default async function heatCheck(): Promise<Response> {
  const key = cronKey();
  const site = process.env["URL"];
  if (key === undefined || site === undefined) {
    console.error("[heat-check] AUTH_SECRET or URL is not set");
    return new Response("Not configured", { status: 500 });
  }
  const response = await fetch(`${site}/api/cron/heat-check`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) console.error("[heat-check]", response.status, await response.text());
  return new Response(null, { status: response.ok ? 204 : 502 });
}

export const config = { schedule: "*/15 * * * *" };
