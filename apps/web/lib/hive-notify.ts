import type { NotificationMessage, NotificationReceipt, Notifier } from "@galaxy-farm/core";

/**
 * Farm alerts to a phone through Hive (Eli, 2026-12-02).
 *
 * Every household app shares one ntfy topic per person, kept by Hive's notify
 * service (Fridge-Board `netlify/functions/notify.mjs`, `POST /api/notify`).
 * GalaxyFarm never talks to ntfy for a Hive person: it names them by email and
 * Hive finds their topic, applies their own choices (GalaxyFarm switched off,
 * quiet hours) and sends.
 *
 * This is the "push" channel's first try: a person Hive reached, or one who
 * switched GalaxyFarm off there, is done; anyone else (no Hive account, Hive
 * down) falls back to this site's own web push, so nobody hears it twice and
 * nobody hears nothing. The breeder, who is not in Hive, keeps his own topic
 * (`lib/ntfy.ts`).
 *
 * Environment: HIVE_NOTIFY_KEY (this app's key, one of Hive's HIVE_NOTIFY_KEYS
 * as `galaxyfarm=<key>`), HIVE_ORIGIN (default https://hive.flyingdoublemranch.com),
 * GALAXYFARM_PUBLIC_URL for where a tap lands.
 */

export interface HiveConfig {
  readonly key: string;
  readonly origin: string;
  readonly click: string;
}

export function hiveConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): HiveConfig | undefined {
  const key = env["HIVE_NOTIFY_KEY"]?.trim();
  if (key === undefined || key.length < 24) return undefined;
  const origin = (env["HIVE_ORIGIN"]?.trim() || "https://hive.flyingdoublemranch.com").replace(
    /\/$/,
    "",
  );
  const site = (env["GALAXYFARM_PUBLIC_URL"]?.trim() || "https://flyingdoublemranch.com").replace(
    /\/$/,
    "",
  );
  return { key, origin, click: `${site}/admin` };
}

/** What Hive did: reached is true when the person is taken care of (sent, held, or muted by them). */
export async function sendToHive(
  config: HiveConfig,
  input: NotificationMessage,
  fetcher: typeof fetch = fetch,
): Promise<{ reached: boolean }> {
  const response = await fetcher(`${config.origin}/api/notify`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-hive-notify-key": config.key },
    body: JSON.stringify({
      to: { email: input.to },
      app: "galaxyfarm",
      title: input.subject.slice(0, 120),
      message: input.body.slice(0, 1000),
      click: config.click,
      tags: ["cow"],
    }),
    signal: AbortSignal.timeout(8000),
  });
  // 404: no Hive person with that email. Not an error, just not Hive's to send.
  if (response.status === 404) return { reached: false };
  if (!response.ok) throw new Error(`Hive answered ${response.status}`);
  const out = (await response.json().catch(() => ({}))) as {
    sent?: number;
    queued?: number;
    skipped?: number;
  };
  return { reached: (out.sent ?? 0) + (out.queued ?? 0) + (out.skipped ?? 0) > 0 };
}

/**
 * The phone channel: Hive first, this site's web push for anyone Hive did not
 * reach. Either part may be missing; with neither there is no channel.
 */
export function phoneNotifier(
  hive: HiveConfig | undefined,
  webPush: Notifier | undefined,
  fetcher: typeof fetch = fetch,
): Notifier | undefined {
  if (hive === undefined) return webPush;
  return {
    async send(input: NotificationMessage): Promise<NotificationReceipt> {
      let reached = false;
      let hiveError: unknown;
      try {
        reached = (await sendToHive(hive, input, fetcher)).reached;
      } catch (error) {
        hiveError = error;
      }
      if (reached) return {};
      if (webPush !== undefined) return webPush.send(input);
      if (hiveError !== undefined) throw hiveError;
      return {};
    },
  };
}
