/**
 * Serwist service worker entry point (spec §3, §4.2).
 *
 * The data layer has been offline-capable since the sync engine landed: every
 * screen reads IndexedDB through a live query, so a page already open redraws
 * with no signal at all. What the app could not do was *start*. With nothing
 * serving the document and the JavaScript that boots it, a barn screen power-
 * cycled while the wifi was down had nothing to open — a full local store sat
 * on the device, unreachable. That gap is the whole difference between "the
 * data works offline" and "the app works offline", and closing it is what this
 * file is for.
 *
 * Compiled by `@serwist/next` into `public/sw.js` (see `next.config.ts`), which
 * is why the precache manifest arrives as a global rather than an import: the
 * bundler substitutes `self.__SW_MANIFEST` with the list of every asset this
 * build emitted, each with its content hash.
 */
import { defaultCache } from "@serwist/next/worker";
import type { PrecacheEntry, RuntimeCaching, SerwistGlobalConfig } from "serwist";
import {
  ExpirationPlugin,
  NetworkFirst,
  NetworkOnly,
  Serwist,
  StaleWhileRevalidate,
} from "serwist";

import {
  APP_SHELL_CACHE,
  OFFLINE_ROUTE,
  drawsFresh,
  mayCacheDocument,
  opensFromDevice,
  parsePushPayload,
} from "@/lib/sw-contract";
import {
  isKeptSurface,
  KEEP_SHELLS,
  keepShells,
  keptShellFor,
  shellsToKeep,
} from "@/lib/shell-routes";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

/** A month. Long enough that a screen left in a barn over a bad-signal winter still boots. */
const APP_SHELL_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

/** The one place the bundler writes the list of this build's files, each with its content hash. */
const manifest = self.__SW_MANIFEST;

/** Different for every build, so the screens kept for offline are fetched again after a deploy. */
const BUILD = (() => {
  const text = JSON.stringify(manifest ?? []);
  let hash = 0;
  for (let at = 0; at < text.length; at += 1)
    hash = (Math.imul(hash, 31) + text.charCodeAt(at)) | 0;
  return hash.toString(36);
})();

/**
 * Room for every owner screen kept for offline (audit J1, about seventy) and
 * the record pages a person opens, so a kept screen is not pushed out by use.
 */
const APP_SHELL_MAX_ENTRIES = 200;

/**
 * A signed-in page the device could not fetch and does not hold under its own
 * address (audit J1): the kept copy of that screen, or of that kind of record.
 *
 * A strategy with a `handlerDidError` of its own is not given Serwist's
 * `fallbacks` entry, so the offline page is answered from here as well.
 */
const keptShells = {
  handlerDidError: async ({ request }: { request: Request }): Promise<Response | undefined> =>
    (await keptShellFor(await caches.open(APP_SHELL_CACHE), new URL(request.url).pathname)) ??
    (await serwist.matchPrecache(OFFLINE_ROUTE)) ??
    retryPage(),
};

/**
 * The last answer when a page could not be fetched, nothing is kept for it and
 * the offline page is not in the precache either (a navigation the browser
 * cancelled and restarted, or a worker still installing). Without it the
 * strategy throws `no-response`, and the browser shows a network error for a
 * page the server would have answered a moment later.
 */
const retryPage = (): Response =>
  new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Could not load</title><body style="font:16px system-ui;margin:2rem"><p>This page did not load.</p><p><a href="">Try again</a></p>',
    { status: 503, headers: { "content-type": "text/html; charset=utf-8" } },
  );

/**
 * What may be written to the app-shell cache: a page, and nothing else.
 *
 * The rule itself is `mayCacheDocument` in `lib/sw-contract.ts`, where it can
 * be tested without a worker, and where the reasoning lives. In short: a
 * sign-in or pairing redirect must never be stored under a board's own URL,
 * or a screen whose session is fine renders a sign-in page every time a
 * navigation falls back to the cache.
 *
 * Defining `cacheWillUpdate` at all replaces `NetworkFirst`'s default
 * (`cacheOkAndOpaquePlugin`, which allows both 200 and opaque status 0), which
 * is why the 200 is asserted there rather than assumed here.
 */
const onlyPlainDocuments = {
  cacheWillUpdate: async ({ response }: { response: Response }): Promise<Response | null> =>
    mayCacheDocument(response) ? response : null,
};

/**
 * Caching rules, matched in order — the first one that matches answers.
 *
 * These two sit in front of `defaultCache` because both of its equivalents are
 * wrong for this app rather than merely different.
 */
const runtimeCaching: RuntimeCaching[] = [
  {
    /**
     * Our own API is never answered from a cache.
     *
     * `defaultCache` puts a 24-hour NetworkFirst in front of `/api/*`, which is
     * a sensible default for an app that reads through its API. This one does
     * not read through its API at all — §4.2 has every screen reading the local
     * store — so the only `/api` traffic is sync, auth and presigning, and a
     * cached copy of any of the three is actively harmful. A replayed
     * `/api/sync/pull` would hand the engine a stale cursor page and quietly
     * convince it that it is up to date; a replayed auth response would answer
     * for a device whose token was revoked ten minutes ago, which is the one
     * thing §4.4 promises a revoke does not survive.
     *
     * Offline, this fails fast, which is exactly what the sync engine expects:
     * it counts an unreachable server as `offline` and drains the outbox when
     * signal returns.
     */
    matcher: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith("/api/"),
    handler: new NetworkOnly(),
  },
  {
    /**
     * What the customer has just changed is asked of the server first.
     *
     * A signed form and a sent request are read from the server on every
     * visit. The stale-while-revalidate rule below would paint the copy from
     * before the change, so a reload after signing showed Sign again until the
     * second load. Network first; the cached copy is only the offline fallback.
     */
    matcher: ({ request, sameOrigin, url }) =>
      sameOrigin && request.mode === "navigate" && drawsFresh(url.pathname),
    handler: new NetworkFirst({
      cacheName: APP_SHELL_CACHE,
      networkTimeoutSeconds: 4,
      plugins: [
        onlyPlainDocuments,
        new ExpirationPlugin({
          maxEntries: APP_SHELL_MAX_ENTRIES,
          maxAgeSeconds: APP_SHELL_MAX_AGE_SECONDS,
          maxAgeFrom: "last-used",
        }),
      ],
    }),
  },
  {
    /**
     * The signed-in surfaces open from the copy already on the device.
     *
     * Both read everything they show from the local store (§4.2), so the
     * document is only a shell, and waiting on the server for it was the whole
     * of the pause Eli saw opening the app: a cold function start, every time.
     * The cached shell paints at once, the network copy replaces it in the
     * background, and `RefreshOnOpen` re-asks the server for the few
     * server-rendered pieces (the office board, the names behind the ticks).
     *
     * The customer portal, the sitter's page and Dad's breeder page draw more
     * of themselves on the server, so their cached copy can be a visit old for
     * the second it takes `RefreshOnOpen` to come back. That second of last
     * visit's page beats several seconds of a blank one on a cold start.
     */
    matcher: ({ request, sameOrigin, url }) =>
      sameOrigin && request.mode === "navigate" && opensFromDevice(url.pathname),
    handler: new StaleWhileRevalidate({
      cacheName: APP_SHELL_CACHE,
      plugins: [
        onlyPlainDocuments,
        keptShells,
        new ExpirationPlugin({
          maxEntries: APP_SHELL_MAX_ENTRIES,
          maxAgeSeconds: APP_SHELL_MAX_AGE_SECONDS,
          maxAgeFrom: "last-used",
        }),
      ],
    }),
  },
  {
    /**
     * The document itself — the app shell.
     *
     * Network first, so a screen that can reach the server always renders the
     * current build, and the cached copy is a fallback rather than the source.
     * Two departures from `defaultCache`'s equivalent, both about the barn:
     *
     * `networkTimeoutSeconds` is short because the failure that matters here is
     * not "no network", which the browser reports immediately, but a wifi
     * bridge that accepts the connection and then says nothing. Without a
     * timeout the screen sits blank waiting for it; with one it falls back to
     * the copy it already has, which is a working app.
     *
     * The entries live for a month rather than a day. A 24-hour expiry means a
     * kiosk that spends a weekend out of signal wakes up with its own shell
     * expired out from under it — offline, with nothing to serve, holding a
     * local store full of data it can no longer draw.
     */
    matcher: ({ request, sameOrigin }) => sameOrigin && request.mode === "navigate",
    handler: new NetworkFirst({
      cacheName: APP_SHELL_CACHE,
      networkTimeoutSeconds: 4,
      plugins: [
        onlyPlainDocuments,
        new ExpirationPlugin({
          maxEntries: APP_SHELL_MAX_ENTRIES,
          maxAgeSeconds: APP_SHELL_MAX_AGE_SECONDS,
          maxAgeFrom: "last-used",
        }),
      ],
    }),
  },
  ...defaultCache,
];

const serwist = new Serwist({
  precacheEntries: manifest,
  /**
   * **A new build takes over the moment it has installed.**
   *
   * This used to be `false`, on the theory that the page would ask for the
   * swap when it was ready (`lib/sw-update.ts`). That never happens inside
   * Hive: Hive keeps every app's frame loaded for the whole session and
   * reloading the frame does not end the wait (the new page loads before the
   * old one lets go), so a worker that waits to be asked waits for as long as
   * Hive is open, and people kept seeing last week's build.
   *
   * Swapping under a running page is safe because the page reloads the moment
   * the swap happens (`controllerchange` in `pwa-shell.tsx`), before it can ask
   * for a chunk the new precache has swept away. Nothing here touches the data:
   * records and the queue of unsent changes live in IndexedDB, which a worker
   * swap never clears.
   */
  skipWaiting: true,
  /**
   * Claim on activation, so the first visit is protected without a reload —
   * and so that `controllerchange` fires when a later build takes over, which
   * is the signal the client reloads on.
   */
  clientsClaim: true,
  navigationPreload: false,
  runtimeCaching,
  fallbacks: {
    entries: [
      {
        /**
         * Somewhere honest to land when a document is wanted that this device
         * has never seen and cannot fetch. Precached by `next.config.ts` — a
         * fallback that needed the network would be no fallback at all.
         *
         * Scoped to documents on purpose: an image or a stylesheet that cannot
         * be fetched should fail as itself, not resolve to a page of HTML.
         */
        url: OFFLINE_ROUTE,
        matcher: ({ request }) => request.destination === "document",
      },
    ],
  },
});

serwist.addEventListeners();

/**
 * Every owner screen, on the device before it is needed (audit J1).
 *
 * The page asks once it is up and signed in (`KeepShells`). One run at a
 * time: a second tab asking joins the run in flight. Someone else signing in
 * on the same device goes after it, so their own run is never skipped.
 */
let keeping:
  { readonly who: string; readonly surface: string; readonly run: Promise<unknown> } | undefined;

self.addEventListener("message", (event) => {
  const asked = event.data as { type?: unknown; who?: unknown; surface?: unknown } | null;
  if (asked?.type !== KEEP_SHELLS || typeof asked.who !== "string") return;
  const who = asked.who;
  // The barn boards and the breeder's pages are kept the same way, each for
  // its own surface; a page from before surfaces were named means the owner's.
  const surface = isKeptSurface(asked.surface) ? asked.surface : "admin";
  if (keeping?.who === who && keeping.surface === surface) {
    event.waitUntil(keeping.run);
    return;
  }
  const run = Promise.resolve(keeping?.run)
    .then(() => caches.open(APP_SHELL_CACHE))
    .then((cache) =>
      keepShells({
        cache,
        fetchPage: (url) =>
          fetch(url, {
            credentials: "same-origin",
            // As a navigation is: a redirect to sign in is seen as one and not kept.
            redirect: "manual",
            // A page that never answers must not hold the run, or the worker, open.
            signal: AbortSignal.timeout(30_000),
          }),
        mayKeep: mayCacheDocument,
        build: BUILD,
        who,
        urls: shellsToKeep(surface),
      }),
    )
    .catch(() => undefined)
    .finally(() => {
      if (keeping?.run === run) keeping = undefined;
    });
  keeping = { who, surface, run };
  event.waitUntil(run);
});

/**
 * Web push (spec §6, issue #41).
 *
 * Deliberately below `addEventListeners()` and deliberately touching nothing
 * above it: the caching and update policy is settled (#35) and load-bearing for
 * the barn screens. These are two more listeners on the same worker, added the
 * way any other listener would be, and Serwist neither knows nor cares.
 *
 * A worker is the only place a notification can be shown when the app is
 * closed, which is the entire reason push exists here — a tank-freeze warning
 * that waits for somebody to open the app is a warning that arrives after the
 * freeze.
 */

/** The app's own icon, so a notification is recognizable on a lock screen. */
const NOTIFICATION_ICON = "/icons/icon-192.png";

self.addEventListener("push", (event) => {
  // Read synchronously. `event.data` is not available once the handler has
  // yielded, and a payload read after an await is a payload that is gone.
  const payload = parsePushPayload(event.data?.text());

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: NOTIFICATION_ICON,
      // Where the tap goes. Carried on the notification rather than in a
      // closure, because `notificationclick` may fire in a worker that has
      // since been killed and restarted — a variable would not survive that,
      // and the notification does.
      data: { url: payload.url },
      /**
       * Every notification stands on its own.
       *
       * A `tag` would let a second notification replace the first, which
       * sounds tidy and is wrong here: "Andromeda is calving" and "Dolly is
       * calving" are the same trigger about different cows, and collapsing
       * them loses one of the two animals.
       */
    }),
  );
});

/**
 * A tap on a notification.
 *
 * The behavior worth naming is the focus: a farm phone that already has the
 * app open should come back to *that* window rather than get a second copy of
 * an app whose whole state is a local database — two windows means two sync
 * loops and a person wondering which one is real. So an existing window on
 * this origin is focused and steered, and a new one is opened only when there
 * is nothing to come back to.
 */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const target = new URL(
    (event.notification.data as { url?: string } | undefined)?.url ?? "/",
    self.location.origin,
  ).href;

  event.waitUntil(
    (async () => {
      // `includeUncontrolled` because a window opened before this worker took
      // over is still the window somebody is looking at.
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });

      for (const client of windows) {
        if (new URL(client.url).origin !== self.location.origin) continue;

        await client.focus();
        if (client.url !== target) {
          // Not every browser allows a worker to navigate a client it does not
          // control. Focusing already got somebody to the app, so a refused
          // navigation is a worse landing rather than a failure.
          await client.navigate(target).catch(() => undefined);
        }
        return;
      }

      await self.clients.openWindow(target);
    })(),
  );
});
