import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The key a scheduled job shows a cron route.
 *
 * `CRON_SECRET` when one is set (an outside scheduler needs a value it can be
 * given). Otherwise one derived from `AUTH_SECRET`, which the site already
 * has, so the site's own scheduled functions can call its cron routes with
 * nothing new to set up and nothing to paste anywhere. Undefined when neither
 * is set: a cron route then refuses everyone.
 */
export function cronKey(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string | undefined {
  const set = env["CRON_SECRET"]?.trim();
  if (set !== undefined && set !== "") return set;
  const auth = env["AUTH_SECRET"]?.trim();
  if (auth === undefined || auth === "") return undefined;
  return createHmac("sha256", auth).update("galaxy-farm-cron").digest("base64url");
}

/** Does this request carry the cron key, as a bearer token or `x-cron-secret`? */
export function cronAuthorized(
  request: Request,
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  const expected = cronKey(env);
  if (expected === undefined) return false;
  const offered =
    request.headers.get("authorization")?.replace(/^Bearer /i, "") ??
    request.headers.get("x-cron-secret") ??
    "";
  const a = Buffer.from(offered);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
