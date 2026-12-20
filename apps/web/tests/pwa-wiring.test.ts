import { describe, expect, it } from "vitest";

import { appPageRoutes } from "../../../tools/routes.js";
import { listFiles, readText } from "../../../tools/workspace.js";
import { offlineHome } from "../lib/offline-home.js";
import { OFFLINE_ROUTE } from "../lib/sw-contract.js";

/**
 * The PWA shell, asserted as wiring rather than trusted (issue #11, spec §3).
 *
 * None of this can be caught by typecheck: the service worker is a second
 * program compiled by a bundler plugin, its precache manifest is assembled in
 * `next.config.ts`, and what it serves is decided by string URLs agreeing
 * across three files. Every failure below is silent in development and only
 * shows up on a device with no signal, which is the worst place to find one.
 */

const CONFIG = readText("apps/web/next.config.ts");
const WORKER = readText("apps/web/app/sw.ts");

/** Every surface layout — the root one is the document, not a surface. */
const surfaceLayouts = listFiles("apps/web/app", ["layout.tsx"]).filter(
  (file) => file !== "apps/web/app/layout.tsx",
);

describe("the offline fallback is on the device before it is needed", () => {
  it("is precached at the URL the worker actually serves from", () => {
    // `next.config.ts` cannot import the constant — Next loads it before any
    // path alias exists — so the two are checked against each other here. A
    // fallback precached at a URL nothing falls back to is a page nobody sees.
    expect(CONFIG).toContain(`const OFFLINE_ROUTE = "${OFFLINE_ROUTE}"`);
    expect(WORKER).toContain("OFFLINE_ROUTE");
  });

  it("adds itself to the manifest rather than replacing it", () => {
    // `additionalPrecacheEntries` *replaces* the plugin's scan of `public/`.
    // Reaching for it here would quietly drop the icons and the web app
    // manifest out of the precache, which presents as an installed app with no
    // icon the first time somebody opens it in a dead spot.
    expect(CONFIG).toContain("manifestTransforms");
    expect(CONFIG).not.toMatch(/^\s*additionalPrecacheEntries\s*:/m);
    // Everything the plugin found, and then ours.
    expect(CONFIG).toMatch(/manifest:\s*\[\s*\.\.\.entries/);
  });

  it("has a real page behind it", () => {
    expect(appPageRoutes()).toContain(OFFLINE_ROUTE);
  });

  it("renders without a session, a store, or anything else fetched", () => {
    // The one page in the app that must be renderable with the network down
    // and nothing loaded. Anything request-shaped on it would make it
    // unprerenderable, and an unprerendered fallback cannot be precached.
    const page = readText("apps/web/app/(public)/offline/page.tsx");
    expect(page).toContain('export const dynamic = "force-static"');
    expect(page).not.toMatch(/currentActor|useRecords|useSync|localStore/);
  });

  it("offers one button, to the home that fits the address asked for", () => {
    // The page has no session, so the address is all it has to go on (audit J4).
    const page = readText("apps/web/app/(public)/offline/page.tsx");
    expect(page).toContain("<WayHomeButton />");
    expect(page).not.toMatch(/Kiosk boards|Open Today/);

    expect(offlineHome("/admin/cattle/tank")).toEqual({ href: "/admin", label: "Go to Today" });
    expect(offlineHome("/kiosk/eggs")).toEqual({ href: "/kiosk", label: "Go to the boards" });
    expect(offlineHome("/account/animals")?.href).toBe("/account");
    expect(offlineHome("/sitter/guide")?.href).toBe("/sitter");
    expect(offlineHome("/administer")?.href).toBe("/");
    expect(offlineHome("/signup")).toEqual({ href: "/", label: "Go to the front page" });
    // The home itself could not be loaded: going there again is "Try again".
    expect(offlineHome("/admin")).toBeUndefined();
    expect(offlineHome("/breeder")).toBeUndefined();
  });
});

describe("the kiosk screens do not offer the install bar", () => {
  it("turns the install offer off in the kiosk layout", () => {
    // A barn screen is never a place to install an app from; the offer is for
    // phones and laptops.
    const kiosk = readText("apps/web/app/(kiosk)/layout.tsx");
    const uses = kiosk.match(/<PwaShell unattended offerInstall=\{false\} \/>/g) ?? [];
    expect(uses).toHaveLength(2);
  });
});

describe("a new build does not strand a screen", () => {
  it("makes the waiting worker wait, so the client can decide when it lands", () => {
    // The acceptance criterion this whole update path exists for. Skipping the
    // wait would swap the worker under an open page whose next chunk has just
    // been swept out of the precache.
    expect(WORKER).toMatch(/skipWaiting:\s*false/);
    // And claiming is what makes `controllerchange` fire when it finally does
    // take over, which is the signal the page reloads on.
    expect(WORKER).toMatch(/clientsClaim:\s*true/);
  });

  it("is mounted on every surface", () => {
    // Not in the root layout: everything it renders needs the theme and
    // density tokens, and those are declared on the surface element. A surface
    // that forgot it would be one that never hears about a new build.
    const missing = surfaceLayouts.filter((file) => !readText(file).includes("<PwaShell"));

    expect(missing).toEqual([]);
  });

  it("applies updates by itself on exactly the screens nobody reloads", () => {
    // `unattended` is a decision about who is standing in front of the screen,
    // and the kiosk is the only surface where the answer is "nobody".
    const unattended = surfaceLayouts.filter((file) =>
      readText(file).includes("<PwaShell unattended"),
    );

    expect(unattended).toEqual(["apps/web/app/(kiosk)/layout.tsx"]);
  });
});

describe("the compiled worker is a build artifact, not a source file", () => {
  it("is kept out of the repository", () => {
    // Committing it would give every device whatever precache manifest was
    // current the last time somebody happened to build locally.
    const ignored = readText(".gitignore");
    expect(ignored).toContain("/apps/web/public/sw.js");
  });

  it("is listed as a build output, so a cached build still ships one", () => {
    // It lands outside `.next` because a worker only controls paths below its
    // own URL. Turborepo restores what it is told to restore, and a cache hit
    // that left this behind would publish an app with no worker at all.
    expect(readText("turbo.json")).toContain("public/sw.js");
  });
});

describe("the web app manifest still describes something installable", () => {
  it("is linked from the document", () => {
    expect(readText("apps/web/app/layout.tsx")).toContain('manifest: "/manifest.json"');
  });

  it("carries both an ordinary and a maskable icon at both sizes", () => {
    // Maskable is not a nicety: without one, Android puts the square icon in a
    // circle and crops the mark.
    const manifest = JSON.parse(readText("apps/web/public/manifest.json")) as {
      display: string;
      icons: Array<{ sizes: string; purpose: string }>;
    };

    expect(manifest.display).toBe("standalone");
    for (const purpose of ["any", "maskable"]) {
      for (const size of ["192x192", "512x512"]) {
        expect(
          manifest.icons.some((icon) => icon.purpose === purpose && icon.sizes === size),
          `manifest.json is missing a ${size} ${purpose} icon`,
        ).toBe(true);
      }
    }
  });

  it("claims its own links, so a shared one opens the installed app where the phone allows", () => {
    const manifest = JSON.parse(readText("apps/web/public/manifest.json")) as {
      id: string;
      scope: string;
      start_url: string;
      handle_links: string;
      launch_handler: { client_mode: string[] };
    };
    // The id is the start URL Chrome already derived, so no install becomes
    // a second app.
    expect(manifest.id).toBe(manifest.start_url);
    expect(manifest.scope).toBe("/");
    expect(manifest.handle_links).toBe("preferred");
    // Into the window already open, not a stack of them.
    expect(manifest.launch_handler.client_mode[0]).toBe("navigate-existing");
  });

  it("carries a signed-out visitor's tabs through sign-in, not just the page", () => {
    expect(readText("apps/web/middleware.ts")).toContain(
      "`${request.nextUrl.pathname}${request.nextUrl.search}`",
    );
  });
});

describe("the worker can receive a notification (§6, issue #41)", () => {
  it("handles a push, and shows something for every one", () => {
    // A `push` event that shows no notification is a "silent push", and
    // browsers answer repeated silent pushes by showing their own notice or
    // revoking the permission outright.
    expect(WORKER).toMatch(/addEventListener\("push"/);
    expect(WORKER).toContain("showNotification");
    expect(WORKER).toContain("parsePushPayload");
  });

  it("focuses a window that is already open rather than opening a second app", () => {
    // Two windows means two sync loops and somebody wondering which one is
    // real. `openWindow` is the fallback, not the first move.
    expect(WORKER).toMatch(/addEventListener\("notificationclick"/);
    expect(WORKER).toContain("matchAll");
    expect(WORKER).toContain("client.focus()");
  });

  it("leaves the caching and update policy alone", () => {
    // #35 settled both and the barn screens depend on them. Push is two extra
    // listeners on the same worker; a change here would be a change to what a
    // screen with no signal can still open.
    expect(WORKER).toContain("skipWaiting: false");
    expect(WORKER).toContain("clientsClaim: true");
    expect(WORKER).toMatch(/new NetworkOnly\(\)/);
    expect(WORKER).toContain("app-shell");
  });

  it("keeps a sign-in redirect out of the app-shell cache", () => {
    // The rule and its reasoning are `mayCacheDocument` in `lib/sw-contract.ts`,
    // and `sw-cacheability.test.ts` proves the rule itself. What is asserted
    // here is that the worker actually asks it: a `NetworkFirst` with no
    // `cacheWillUpdate` falls back to Workbox's default, which caches an opaque
    // redirect happily — and the entry it writes under a board's URL is a page
    // asking the screen to sign in, served from then on every time a
    // navigation times out (spec §4.4).
    expect(WORKER).toContain("cacheWillUpdate");
    expect(WORKER).toContain("mayCacheDocument");
  });
});

describe("signing in and out are not undone by the middleware", () => {
  // `auth(...)` middleware re-issues the arriving session's cookie on every
  // response it handles. On `/api/auth/*` that cookie beat the route's own on
  // Netlify, so sign-out kept the session and signing in as someone else kept
  // the previous person.
  const matcher = /matcher:\s*\[\s*"([^"]+)"/.exec(readText("apps/web/middleware.ts"))?.[1];

  it("keeps Auth.js's own routes out of the middleware", () => {
    expect(matcher).toBe("/api/((?!auth/).*)");
    const api = new RegExp(`^${matcher ?? ""}$`);
    expect(api.test("/api/auth/signout")).toBe(false);
    expect(api.test("/api/auth/callback/credentials")).toBe(false);
    expect(api.test("/api/auth/session")).toBe(false);
    expect(api.test("/api/sync/pull")).toBe(true);
    expect(api.test("/api/board/today")).toBe(true);
  });
});
