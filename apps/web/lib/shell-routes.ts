/**
 * The owner's screens, as the service worker and the page both need to know
 * them (audit J1, J2).
 *
 * Pure, with no `window` and no worker globals, for the same reason as
 * `sw-contract.ts`: `app/sw.ts` and the app are two programs and this is
 * imported by both. `apps/web/tests/shell-routes.test.ts` reads the pages on
 * disk and fails when one is missing here, so a new screen cannot be left
 * without an offline copy by forgetting this file.
 */

import { DEVICE_FIRST_SURFACES } from "./sw-contract";

/** Every owner screen with a fixed address. Each one's page is put on the device. */
export const OWNER_SHELL_ROUTES = [
  "/admin",
  "/admin/animals",
  "/admin/breeding",
  "/admin/business",
  "/admin/calendar",
  "/admin/cattle",
  "/admin/cattle/ancestors",
  "/admin/cattle/breeding",
  "/admin/cattle/calving",
  "/admin/cattle/candidates",
  "/admin/cattle/catalog",
  "/admin/cattle/feed",
  "/admin/cattle/group",
  "/admin/cattle/group/sheet",
  "/admin/cattle/health",
  "/admin/cattle/invoices",
  "/admin/cattle/pens",
  "/admin/cattle/prospects",
  "/admin/cattle/risks",
  "/admin/cattle/roadmap",
  "/admin/cattle/sales",
  "/admin/cattle/supplies",
  "/admin/cattle/weights",
  "/admin/chickens/coop",
  "/admin/chickens/eggs",
  "/admin/chickens/flock",
  "/admin/chickens/headcount",
  "/admin/chickens/meat",
  "/admin/chickens/orders",
  "/admin/chores",
  "/admin/contacts",
  "/admin/customers",
  "/admin/eggs",
  "/admin/equipment",
  "/admin/equipment/candidates",
  "/admin/equipment/roadmap",
  "/admin/farm",
  "/admin/feed",
  "/admin/garden",
  "/admin/garden/harvest",
  "/admin/garden/layout",
  "/admin/garden/plantings",
  "/admin/garden/seeds",
  "/admin/glxy",
  "/admin/horses",
  "/admin/horses/breeding",
  "/admin/horses/candidates",
  "/admin/horses/feeding",
  "/admin/horses/pens",
  "/admin/horses/roadmap",
  "/admin/housesitter",
  "/admin/log",
  "/admin/map",
  "/admin/pastures",
  "/admin/pets/cats",
  "/admin/pets/cats/care",
  "/admin/pets/dogs",
  "/admin/pets/dogs/care",
  "/admin/pets/reptiles",
  "/admin/pets/reptiles/care",
  "/admin/reports",
  "/admin/requests",
  "/admin/settings",
  "/admin/settings/apps",
  "/admin/settings/devices",
  "/admin/settings/display",
  "/admin/settings/farm",
  "/admin/settings/notifications",
  "/admin/settings/people",
  "/admin/settings/trash",
  "/admin/settings/watch",
  "/admin/supplies",
] as const;

/**
 * Pages for one record, by what comes before the id.
 *
 * Each of these hands the id to a screen that reads the device, so the page is
 * the same for every record but for the id written into it. One copy per kind
 * is kept, drawn for `SHELL_ID`, and the id asked for is written in when it is
 * served (`fillShell`).
 */
export const OWNER_RECORD_PREFIXES = [
  "/admin/cattle/",
  "/admin/cattle/prospects/",
  "/admin/chickens/flock/",
  "/admin/equipment/",
  "/admin/farm/",
  "/admin/garden/bed/",
  "/admin/glxy/",
  "/admin/horses/",
  "/admin/pets/",
] as const;

/**
 * Record pages that ask the server about their record, so no one copy can
 * stand in for them. Listed so the test knows they were left out on purpose.
 */
export const SERVER_RECORD_PAGES = [
  "/admin/customers/[id]",
  "/admin/customers/[id]/invoice",
] as const;

/**
 * The id the kept record pages are drawn for: the last id there can be, which
 * no record has. It is the only text swapped when a copy is served.
 */
export const SHELL_ID = "7ZZZZZZZZZZZZZZZZZZZZZZZZZ";

const RECORD_ID = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/** The address of the kept copy for a record page, and the id it was asked for. */
export function recordShellFor(
  pathname: string,
): { readonly shell: string; readonly id: string } | undefined {
  for (const prefix of OWNER_RECORD_PREFIXES) {
    if (!pathname.startsWith(prefix)) continue;
    const id = pathname.slice(prefix.length);
    if (RECORD_ID.test(id)) return { shell: `${prefix}${SHELL_ID}`, id };
  }
  return undefined;
}

/** A kept record page, with the id that was asked for written in. */
export function fillShell(html: string, id: string): string {
  return html.split(SHELL_ID).join(id);
}

/**
 * The barn screen's boards (audit J1, for the barn). Each reads the device's
 * own store but the office board, which is the server's last copy. Pairing is
 * left out: it is nothing without the server.
 */
export const KIOSK_SHELL_ROUTES = [
  "/kiosk",
  "/kiosk/calendar",
  "/kiosk/chores",
  "/kiosk/eggs",
  "/kiosk/feed-room",
  "/kiosk/housesitter",
  "/kiosk/machines",
  "/kiosk/office",
  "/kiosk/pen-board",
  "/kiosk/program-day",
] as const;

/**
 * The breeder's pages. Drawn on the server, so what is kept is the last copy,
 * and each says when it loaded. The link's own landing page is left out: it
 * only trades the link for a session.
 */
export const BREEDER_SHELL_ROUTES = ["/breeder", "/breeder/groups", "/breeder/office"] as const;

/** The surfaces whose screens are kept, by the name the page gives the worker. */
export const KEPT_SURFACES = ["admin", "kiosk", "breeder"] as const;
export type KeptSurface = (typeof KEPT_SURFACES)[number];

export function isKeptSurface(value: unknown): value is KeptSurface {
  return (KEPT_SURFACES as readonly unknown[]).includes(value);
}

/** Every address the worker fetches and keeps: the fixed screens, then one page per record kind. */
export function shellsToKeep(surface: KeptSurface = "admin"): readonly string[] {
  if (surface === "kiosk") return KIOSK_SHELL_ROUTES;
  if (surface === "breeder") return BREEDER_SHELL_ROUTES;
  return [...OWNER_SHELL_ROUTES, ...OWNER_RECORD_PREFIXES.map((prefix) => `${prefix}${SHELL_ID}`)];
}

/**
 * Screens that show what the server sent, not what is on the device (audit
 * Part K, "Waits on the server"). With no signal these say when their copy
 * loaded (audit J2).
 */
export const SERVER_DRAWN_ROUTES = [
  "/admin/business",
  "/admin/chickens/orders",
  "/admin/eggs",
  "/admin/housesitter",
  "/admin/requests",
  "/admin/settings/apps",
  "/admin/settings/devices",
  "/admin/settings/notifications",
  "/admin/settings/people",
  "/admin/settings/trash",
] as const;

export function drawsOnServer(pathname: string): boolean {
  if ((SERVER_DRAWN_ROUTES as readonly string[]).includes(pathname)) return true;
  // The breeder's pages, and the office board that is one of them on a barn screen.
  if (pathname === "/kiosk/office" || pathname === "/breeder" || pathname.startsWith("/breeder/")) {
    return true;
  }
  // A customer's page: the open asks above its tabs come from the server.
  const customer = "/admin/customers/";
  return pathname.startsWith(customer) && RECORD_ID.test(pathname.slice(customer.length));
}

/** The message the page sends its worker: "put the owner's screens on this device". */
export const KEEP_SHELLS = "KEEP_SHELLS";

/** The part of a cache the keeper uses. A real `Cache` fits it. */
export interface ShellCache {
  match(url: string, options?: { readonly ignoreVary?: boolean }): Promise<Response | undefined>;
  put(url: string, response: Response): Promise<void>;
  delete(url: string): Promise<boolean>;
}

/**
 * Stamped afresh each time the kept screens are forgotten. A keep run that
 * started before the stamp changed was for whoever left: it stops, and takes
 * back the page it had just put.
 */
export const SHELLS_FORGOTTEN_MARK = "/__shells-forgotten";

async function forgottenStamp(cache: Pick<ShellCache, "match">): Promise<string> {
  try {
    return (await (await cache.match(SHELLS_FORGOTTEN_MARK))?.text()) ?? "";
  } catch {
    return "";
  }
}

/**
 * Where the worker notes what it has fetched: for which build, for whom, which
 * screens were kept and which the server would not give.
 *
 * The build and the person are part of the note because a kept page is only
 * good for both: a page from the build before asks for scripts that are gone,
 * and a page carries the ids of the person it was drawn for. A note for another
 * build or another person counts as no note, so everything is fetched again.
 */
export const SHELLS_KEPT_MARK = "/__shells-kept";

/** How long a screen the server would not give is left alone before it is asked for again. */
export const REFUSED_FOR_MS = 24 * 60 * 60 * 1000;

interface ShellNote {
  readonly build: string;
  readonly who: string;
  readonly kept: string[];
  /** When each was refused: a redirect (not this person's screen) or an error. */
  readonly refused: Record<string, number>;
}

async function noteFor(cache: ShellCache, build: string, who: string): Promise<ShellNote> {
  const fresh: ShellNote = { build, who, kept: [], refused: {} };
  try {
    const mark = await cache.match(SHELLS_KEPT_MARK);
    if (mark === undefined) return fresh;
    const note = (await mark.json()) as Partial<ShellNote> | null;
    if (note?.build !== build || note.who !== who) return fresh;
    return {
      build,
      who,
      kept: Array.isArray(note.kept) ? note.kept.filter((url) => typeof url === "string") : [],
      refused: typeof note.refused === "object" && note.refused !== null ? { ...note.refused } : {},
    };
  } catch {
    return fresh;
  }
}

/**
 * Fetch every owner screen this device does not hold for this build and this
 * person, and keep each one that came back as a page.
 *
 * Asked for by the page (`KEEP_SHELLS`), never run at install: only a
 * signed-in owner gets these pages, and an install can happen on the sign-in
 * screen. A screen the server answered without a page (a redirect, an error)
 * is left alone for a day, so a helper who may not open Business is not asked
 * about it on every open. A screen that could not be reached at all is asked
 * for again next time.
 */
export async function keepShells({
  cache,
  fetchPage,
  mayKeep,
  build,
  who,
  now = Date.now,
  urls = shellsToKeep(),
  atOnce = 4,
}: {
  readonly cache: ShellCache;
  readonly fetchPage: (url: string) => Promise<Response>;
  readonly mayKeep: (response: Response) => boolean;
  /** Anything that changes with each build. */
  readonly build: string;
  /** The signed-in person the pages are drawn for. */
  readonly who: string;
  readonly now?: () => number;
  readonly urls?: readonly string[];
  /** A few at a time, so this never crowds out what the person is doing. */
  readonly atOnce?: number;
}): Promise<{ readonly kept: number; readonly missed: number }> {
  const stamp = await forgottenStamp(cache);
  const note = await noteFor(cache, build, who);
  const done = new Set(note.kept);
  const wanted: string[] = [];
  for (const url of urls) {
    const refusedAt = note.refused[url];
    if (refusedAt !== undefined && now() - refusedAt < REFUSED_FOR_MS) continue;
    if (!done.has(url) || (await cache.match(url, { ignoreVary: true })) === undefined) {
      wanted.push(url);
    }
  }

  let kept = 0;
  let missed = 0;
  // Noted as it goes: a worker stopped halfway keeps what it got.
  const write = () =>
    cache.put(
      SHELLS_KEPT_MARK,
      new Response(JSON.stringify({ build, who, kept: [...done], refused: note.refused })),
    );
  let forgotten = false;
  const next = () => (forgotten ? undefined : wanted.shift());
  await Promise.all(
    Array.from({ length: atOnce }, async () => {
      for (let url = next(); url !== undefined; url = next()) {
        try {
          const response = await fetchPage(url);
          const keep = mayKeep(response);
          if (keep) await cache.put(url, response);
          // Checked after the put: one made before the stamp is in the
          // forget's own sweep, one made after is taken back here. A refusal
          // after sign-out is the server saying so, not one to note for a day.
          if (forgotten || (await forgottenStamp(cache)) !== stamp) {
            forgotten = true;
            // crud-guard: allow-unconfirmed — a cached copy of a page; every record stays where it is
            if (keep) await cache.delete(url);
            return;
          }
          if (keep) {
            done.add(url);
            delete note.refused[url];
            kept += 1;
          } else {
            note.refused[url] = now();
            missed += 1;
          }
          await write();
          // A forget that landed between the check and the note: the note is
          // for whoever left, so it goes too.
          if ((await forgottenStamp(cache)) !== stamp) {
            forgotten = true;
            // crud-guard: allow-unconfirmed — the note of kept pages, not a record
            await cache.delete(SHELLS_KEPT_MARK);
            return;
          }
        } catch {
          // No answer at all: no signal, or the server too slow. Nothing to note.
          missed += 1;
        }
      }
    }),
  );
  return { kept, missed };
}

/**
 * Take the kept screens off this device, at sign-out and when a barn screen
 * is unpaired: they were drawn for whoever is leaving. Every page the device
 * opens from its own copy goes (the sitter's and the account page too), since
 * one mark covers them all. The stamp goes first, so a keep run still under
 * way stops rather than putting pages back. A real `Cache` fits.
 */
export async function forgetShells(
  cache: Pick<ShellCache, "put" | "delete"> & {
    keys(): Promise<readonly { readonly url: string }[]>;
  },
): Promise<void> {
  await cache.put(SHELLS_FORGOTTEN_MARK, new Response(`${Date.now()}-${Math.random()}`));
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url);
    if (
      pathname === SHELLS_KEPT_MARK ||
      DEVICE_FIRST_SURFACES.some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
      )
    ) {
      // crud-guard: allow-unconfirmed — a cached copy of a page; every record stays where it is
      await cache.delete(request.url);
    }
  }
}

/**
 * The kept page for an address the device could not fetch and does not hold.
 *
 * Two cases. The same screen asked for with a query (a Log link, a filter):
 * the page reads the query on the device, so the plain copy serves. And a
 * record's page: the one kept copy for its kind, with this record's id
 * written in.
 */
export async function keptShellFor(
  cache: ShellCache,
  pathname: string,
): Promise<Response | undefined> {
  const plain = await cache.match(pathname, { ignoreVary: true });
  if (plain !== undefined) return plain;

  const record = recordShellFor(pathname);
  if (record === undefined) return undefined;
  const kept = await cache.match(record.shell, { ignoreVary: true });
  if (kept === undefined) return undefined;
  return new Response(fillShell(await kept.text(), record.id), {
    status: 200,
    headers: { "content-type": kept.headers.get("content-type") ?? "text/html; charset=utf-8" },
  });
}
