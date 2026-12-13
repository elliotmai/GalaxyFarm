import { cronKey } from "../../lib/cron-auth";

/**
 * Every hour, ask the site to send the reminders that are due
 * (`/api/cron/reminders`). The work is in the route, where the app's database
 * lives; this only keeps time. Hourly, not daily: the route waits for morning
 * on the farm's own clock, and an alert on the semen tank should not wait for
 * the next morning.
 */
export default async function reminders(): Promise<Response> {
  const key = cronKey();
  const site = process.env["URL"];
  if (key === undefined || site === undefined) {
    console.error("[reminders] AUTH_SECRET or URL is not set");
    return new Response("Not configured", { status: 500 });
  }
  const response = await fetch(`${site}/api/cron/reminders`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) console.error("[reminders]", response.status, await response.text());
  return new Response(null, { status: response.ok ? 204 : 502 });
}

export const config = { schedule: "5 * * * *" };
