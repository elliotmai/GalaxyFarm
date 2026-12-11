/**
 * What the page and its service worker have agreed on.
 *
 * Two constants, in their own file for a reason worth stating: this is the only
 * module imported by *both* programs. `app/sw.ts` is compiled against
 * `lib.webworker` — no `window`, no `document` — and everything else in the app
 * is compiled against `lib.dom`, so nothing that touches either can be shared
 * across the line. A file with no runtime at all can be.
 *
 * See the note in `apps/web/tsconfig.json` for why they are two programs.
 */

/**
 * The offline fallback route.
 *
 * Three places have to agree on it: the worker that serves it, the page that
 * renders it, and the precache entry in `next.config.ts` that puts it on the
 * device. The config cannot import this — Next loads it before any path alias
 * exists — so `apps/web/tests/pwa-wiring.test.ts` fails if the literal there
 * ever stops matching. A fallback precached at a URL the worker does not serve
 * from is a page nobody would ever see.
 */
export const OFFLINE_ROUTE = "/offline";

/**
 * The app-shell cache's name, and why it carries a version.
 *
 * Bumping it makes every device drop what it is holding and start again. That
 * matters because of what the worker's `onlyPlainDocuments` refuses to store: a
 * screen that already has a sign-in page cached under a board's URL would keep
 * being handed it every time a navigation timed out, and a rule that only
 * governs future writes cannot reach a poisoned entry that is already there.
 * `maxAgeFrom: "last-used"` means it would never age out on its own either —
 * being served is what keeps it fresh.
 *
 * Here, not in the worker, because the page empties it at sign-out too.
 */
export const APP_SHELL_CACHE = "app-shell-v2";

/**
 * The message a waiting worker understands as "take over now".
 *
 * Serwist registers a listener for exactly this shape when `skipWaiting` is
 * off, following the convention Workbox set. It is a string on a wire between
 * two programs, so it is written down once rather than typed out at both ends.
 */
export const SKIP_WAITING = "SKIP_WAITING";

/**
 * What a push notification carries, once the worker has opened it.
 *
 * The wire shape agreed with `@galaxy-farm/infra-push`, which writes it. It
 * cannot be imported from there: this file is compiled into the worker, which
 * has no `node:crypto` and no business linking an adapter — so the two halves
 * are held together by `apps/web/tests/push-payload.test.ts` running the real
 * encoder through the parser below.
 */
export interface PushPayload {
  readonly title: string;
  readonly body: string;
  /** Where a tap lands, as a path on this origin. */
  readonly url: string;
}

/**
 * What a notification says when the payload is missing or unreadable.
 *
 * There has to be one. A `push` event that shows no notification is a "silent
 * push", and browsers answer repeated silent pushes by showing their own
 * "this site was updated in the background" notice or revoking the permission
 * outright — so the failure mode of a truncated payload has to be a vague
 * notification, never no notification.
 */
export const PUSH_FALLBACK: PushPayload = {
  title: "Galaxy Farm",
  body: "Something needs looking at. Open the app to see what.",
  url: "/admin",
};

/**
 * Read a payload defensively.
 *
 * Every field is checked rather than trusted, because this runs on data that
 * arrived over a push service and is parsed inside a worker where a thrown
 * error means the event handler dies and nothing is shown at all.
 */
export function parsePushPayload(raw: string | undefined): PushPayload {
  if (raw === undefined || raw === "") return PUSH_FALLBACK;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // A push service that delivered something we did not send, or a payload
    // cut short. Neither is worth losing the notification over.
    return PUSH_FALLBACK;
  }

  if (typeof parsed !== "object" || parsed === null) return PUSH_FALLBACK;
  const fields = parsed as Record<string, unknown>;
  const text = (key: string, fallback: string): string =>
    typeof fields[key] === "string" && fields[key] !== "" ? (fields[key] as string) : fallback;

  return {
    title: text("title", PUSH_FALLBACK.title),
    body: text("body", PUSH_FALLBACK.body),
    // A relative path only. An absolute URL in a payload is somebody else's
    // origin, and a notification that opens one is the app handing its own
    // tap to a stranger.
    url: text("url", PUSH_FALLBACK.url).startsWith("/")
      ? text("url", PUSH_FALLBACK.url)
      : PUSH_FALLBACK.url,
  };
}

/**
 * Whether a navigation's response may be written to the app-shell cache.
 *
 * Shared with `app/sw.ts` for the same reason as everything else in this file:
 * the worker is a separate program, and this is a rule about its behavior
 * that is worth being able to test without one.
 *
 * The rule is that only a page may be stored, and only under the URL it was
 * actually asked for. What it exists to keep out is a **redirect**, and the
 * redirects a barn screen hits are the ones that ask it to sign in or pair: a
 * session lapses, `middleware.ts` turns the screen away, and the reply to that
 * redirect would otherwise be cached under the board's own URL. From then on
 * every navigation that falls back to the cache — four slow seconds is enough,
 * and Neon's cold start alone can spend them — renders a sign-in page at a
 * screen whose session is fine. It would never age out, either: the app-shell
 * cache measures age from last use, so being served is what keeps it fresh.
 *
 * A navigation request is issued with `redirect: "manual"`, so a redirect
 * arrives as an opaque one with status 0, and the status check alone would
 * catch it. Both other clauses are still written out: `redirected` catches a
 * response that followed one, and the `type` check says outright what this is
 * for rather than leaving it to a reader to work out from `0`.
 */
export function mayCacheDocument(response: {
  readonly status: number;
  readonly redirected?: boolean | undefined;
  readonly type?: string | undefined;
}): boolean {
  return (
    response.status === 200 && response.redirected !== true && response.type !== "opaqueredirect"
  );
}

/**
 * The surfaces whose pages open from the copy cached on the device
 * (stale-while-revalidate in `app/sw.ts`) instead of waiting on the server.
 *
 * Every signed-in surface. Each one asks the server again as soon as it is up
 * (`RefreshOnOpen`), and the household and barn screens read everything else
 * from the local store, so the cached copy only ever stands in for a moment.
 * The public pages are left on network-first: the landing page and sign-in
 * have nothing on the device worth showing first.
 */
export const DEVICE_FIRST_SURFACES = [
  "/admin",
  "/kiosk",
  "/account",
  "/sitter",
  "/breeder",
] as const;

export function opensFromDevice(pathname: string): boolean {
  return DEVICE_FIRST_SURFACES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Pages that show what the customer has just changed: a form they signed, a
 * request they sent. The device copy of these is the page as it was before the
 * change, so a reload paints "Sign" or no request for a moment after the
 * customer has done it. They are answered by the network first; the cached copy
 * only stands in when the network cannot answer (offline).
 */
export const FRESH_PORTAL_SURFACES = ["/account/forms", "/account/requests"] as const;

export function drawsFresh(pathname: string): boolean {
  return FRESH_PORTAL_SURFACES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}
