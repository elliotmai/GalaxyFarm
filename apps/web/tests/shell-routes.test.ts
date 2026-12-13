import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  BREEDER_SHELL_ROUTES,
  KIOSK_SHELL_ROUTES,
  OWNER_RECORD_PREFIXES,
  OWNER_SHELL_ROUTES,
  REFUSED_FOR_MS,
  SERVER_DRAWN_ROUTES,
  SHELLS_FORGOTTEN_MARK,
  SERVER_RECORD_PAGES,
  SHELLS_KEPT_MARK,
  SHELL_ID,
  drawsOnServer,
  fillShell,
  forgetShells,
  keepShells,
  keptShellFor,
  recordShellFor,
  shellsToKeep,
  type ShellCache,
} from "@/lib/shell-routes";
import { mayCacheDocument } from "@/lib/sw-contract";

/** Audit J1: the screens kept on the device for offline. */

const ADMIN = fileURLToPath(new URL("../app/(admin)", import.meta.url));

/** Every owner page on disk, as its route: `/admin/cattle/[id]`. */
function pagesOnDisk(dir = ADMIN, route = ""): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return name.startsWith("_") ? [] : pagesOnDisk(path, `${route}/${name}`);
    }
    return name === "page.tsx" ? [route] : [];
  });
}

const A_COW = "01M8W5Z9BQJ18RJK7ZQA1Z0RN4";

function fakeCache(start: Record<string, string> = {}) {
  const held = new Map(Object.entries(start));
  const cache: ShellCache = {
    match: async (url) =>
      held.has(url)
        ? new Response(held.get(url), { headers: { "content-type": "text/html; charset=utf-8" } })
        : undefined,
    put: async (url, response) => {
      held.set(url, await response.text());
    },
    delete: async (url) => held.delete(url),
  };
  return { cache, held };
}

describe("the list of owner screens", () => {
  it("names every page on disk, so a new screen cannot be left off the device", () => {
    const listed = new Set<string>([
      ...OWNER_SHELL_ROUTES,
      ...OWNER_RECORD_PREFIXES.map((prefix) => `${prefix}[id]`),
      ...SERVER_RECORD_PAGES,
    ]);
    expect(pagesOnDisk().filter((route) => !listed.has(route))).toEqual([]);
    expect([...listed].filter((route) => !pagesOnDisk().includes(route))).toEqual([]);
  });

  it("only calls a real screen server-drawn", () => {
    for (const route of SERVER_DRAWN_ROUTES) expect(OWNER_SHELL_ROUTES).toContain(route);
    expect(drawsOnServer("/admin/business")).toBe(true);
    expect(drawsOnServer(`/admin/customers/${A_COW}`)).toBe(true);
    expect(drawsOnServer("/admin/customers")).toBe(false);
    expect(drawsOnServer("/admin/animals")).toBe(false);
  });

  it("keeps one page per kind of record, after the fixed screens", () => {
    expect(shellsToKeep()).toContain("/admin/cattle");
    expect(shellsToKeep()).toContain(`/admin/cattle/${SHELL_ID}`);
    expect(shellsToKeep()).toHaveLength(OWNER_SHELL_ROUTES.length + OWNER_RECORD_PREFIXES.length);
  });
});

describe("the barn boards and the breeder's pages", () => {
  const KIOSK = fileURLToPath(new URL("../app/(kiosk)", import.meta.url));
  const BREEDER = fileURLToPath(new URL("../app/(breeder)", import.meta.url));

  it("names every barn board on disk but pairing and the catch-all", () => {
    // Pairing is nothing without the server, and the catch-all is not a screen.
    const boards = pagesOnDisk(KIOSK).filter(
      (route) => route !== "/kiosk/pair" && !route.includes("["),
    );
    expect(boards.filter((route) => !KIOSK_SHELL_ROUTES.includes(route as never))).toEqual([]);
    expect(KIOSK_SHELL_ROUTES.filter((route) => !boards.includes(route))).toEqual([]);
  });

  it("names every breeder page on disk but the link's landing page", () => {
    const pages = pagesOnDisk(BREEDER).filter((route) => route !== "/breeder/link");
    expect(pages.filter((route) => !BREEDER_SHELL_ROUTES.includes(route as never))).toEqual([]);
    expect(BREEDER_SHELL_ROUTES.filter((route) => !pages.includes(route))).toEqual([]);
  });

  it("keeps each surface's own screens and no other's", () => {
    expect(shellsToKeep("kiosk")).toEqual(KIOSK_SHELL_ROUTES);
    expect(shellsToKeep("breeder")).toEqual(BREEDER_SHELL_ROUTES);
    expect(shellsToKeep("admin")).toEqual(shellsToKeep());
    expect(shellsToKeep("kiosk").some((route) => route.startsWith("/admin"))).toBe(false);
  });

  it("says the server-drawn ones are the last copy, and the device-read boards nothing", () => {
    expect(drawsOnServer("/kiosk/office")).toBe(true);
    expect(drawsOnServer("/breeder")).toBe(true);
    expect(drawsOnServer("/breeder/groups")).toBe(true);
    expect(drawsOnServer("/kiosk/chores")).toBe(false);
    expect(drawsOnServer("/kiosk")).toBe(false);
    expect(drawsOnServer("/breederish")).toBe(false);
  });
});

describe("a record's page", () => {
  it("is found by what comes before its id", () => {
    expect(recordShellFor(`/admin/cattle/${A_COW}`)).toEqual({
      shell: `/admin/cattle/${SHELL_ID}`,
      id: A_COW,
    });
    expect(recordShellFor(`/admin/chickens/flock/${A_COW}`)?.shell).toBe(
      `/admin/chickens/flock/${SHELL_ID}`,
    );
  });

  it("is not mistaken for a fixed screen beside it", () => {
    expect(recordShellFor("/admin/cattle/pens")).toBeUndefined();
    expect(recordShellFor("/admin/cattle")).toBeUndefined();
    expect(recordShellFor(`/admin/customers/${A_COW}`)).toBeUndefined();
    expect(recordShellFor(`/admin/cattle/${A_COW}/more`)).toBeUndefined();
  });

  it("is served with the id that was asked for written in everywhere", () => {
    const html = `<a href="/admin/cattle/${SHELL_ID}">x</a>{"slug":"${SHELL_ID}"}`;
    expect(fillShell(html, A_COW)).toBe(
      `<a href="/admin/cattle/${A_COW}">x</a>{"slug":"${A_COW}"}`,
    );
  });
});

describe("keeping the screens", () => {
  const page = (url: string) => new Response(`page ${url}`, { status: 200 });
  const signIn = { status: 0, type: "opaqueredirect" } as unknown as Response;

  /** One run for this build and person, unless the test says otherwise. */
  const keep = (
    cache: ShellCache,
    run: Partial<Parameters<typeof keepShells>[0]> & { readonly urls: readonly string[] },
  ) =>
    keepShells({
      cache,
      fetchPage: async (url) => page(url),
      mayKeep: mayCacheDocument,
      build: "build-1",
      who: "eli",
      ...run,
    });

  const note = (held: Map<string, string>) =>
    JSON.parse(held.get(SHELLS_KEPT_MARK) ?? "{}") as {
      build?: string;
      who?: string;
      kept?: string[];
      refused?: Record<string, number>;
    };

  it("fetches every screen once and notes what it kept, for which build and person", async () => {
    const { cache, held } = fakeCache();
    const asked: string[] = [];
    const result = await keep(cache, {
      fetchPage: async (url) => {
        asked.push(url);
        return page(url);
      },
      urls: ["/admin", "/admin/animals", "/admin/log"],
    });

    expect(result).toEqual({ kept: 3, missed: 0 });
    expect(asked.sort()).toEqual(["/admin", "/admin/animals", "/admin/log"]);
    expect(held.get("/admin/log")).toBe("page /admin/log");
    expect(note(held)).toMatchObject({ build: "build-1", who: "eli" });
    expect(note(held).kept?.sort()).toEqual(asked);
  });

  it("asks for nothing the second time", async () => {
    const { cache } = fakeCache();
    const urls = ["/admin", "/admin/animals"];
    await keep(cache, { urls });

    const asked: string[] = [];
    await keep(cache, {
      fetchPage: async (url) => {
        asked.push(url);
        return page(url);
      },
      urls,
    });
    expect(asked).toEqual([]);
  });

  it("fetches a screen again when no note covers it, as on a device from before", async () => {
    const { cache, held } = fakeCache({ "/admin": "page from the build before" });
    await keep(cache, { urls: ["/admin"] });
    expect(held.get("/admin")).toBe("page /admin");
  });

  it("fetches every screen again for a new build", async () => {
    const { cache, held } = fakeCache();
    await keep(cache, { urls: ["/admin"] });

    await keep(cache, {
      build: "build-2",
      fetchPage: async () => new Response("the new build's page", { status: 200 }),
      urls: ["/admin"],
    });
    expect(held.get("/admin")).toBe("the new build's page");
    expect(note(held).build).toBe("build-2");
  });

  it("fetches every screen again for another person on the same device", async () => {
    const { cache, held } = fakeCache();
    await keep(cache, { urls: ["/admin"] });

    await keep(cache, {
      who: "sam",
      fetchPage: async () => new Response("drawn for sam", { status: 200 }),
      urls: ["/admin"],
    });
    expect(held.get("/admin")).toBe("drawn for sam");
    expect(note(held).who).toBe("sam");
  });

  it("does not keep a redirect to sign in, and leaves that screen alone for a day", async () => {
    const { cache, held } = fakeCache();
    let clock = 1_000;
    const first = await keep(cache, {
      fetchPage: async () => signIn,
      now: () => clock,
      urls: ["/admin"],
    });
    expect(first).toEqual({ kept: 0, missed: 1 });
    expect(held.has("/admin")).toBe(false);

    const asked: string[] = [];
    const fetchPage = async (url: string) => {
      asked.push(url);
      return page(url);
    };
    clock += REFUSED_FOR_MS - 1;
    await keep(cache, { fetchPage, now: () => clock, urls: ["/admin"] });
    expect(asked).toEqual([]);

    clock += 1;
    const later = await keep(cache, { fetchPage, now: () => clock, urls: ["/admin"] });
    expect(later.kept).toBe(1);
    expect(note(held).refused).toEqual({});
  });

  it("keeps what it got when the signal drops halfway, and asks for the rest next time", async () => {
    const { cache, held } = fakeCache();
    const result = await keep(cache, {
      fetchPage: async (url) => {
        if (url === "/admin/log") throw new TypeError("Failed to fetch");
        return page(url);
      },
      urls: ["/admin", "/admin/log"],
      atOnce: 1,
    });
    expect(result).toEqual({ kept: 1, missed: 1 });
    expect(held.has("/admin")).toBe(true);
    expect(held.has("/admin/log")).toBe(false);

    const again = await keep(cache, { urls: ["/admin", "/admin/log"] });
    expect(again).toEqual({ kept: 1, missed: 0 });
  });

  it("takes the kept screens off the device at sign-out or unpair, and nothing else", async () => {
    const held = new Set([
      "https://farm.test/admin",
      `https://farm.test/admin/cattle/${SHELL_ID}`,
      "https://farm.test/kiosk",
      "https://farm.test/kiosk/chores",
      "https://farm.test/breeder/groups",
      `https://farm.test${SHELLS_KEPT_MARK}`,
      "https://farm.test/account",
      "https://farm.test/sitter",
      "https://farm.test/administrator",
      "https://farm.test/_next/static/app.js",
    ]);
    await forgetShells({
      keys: async () => [...held].map((url) => ({ url })),
      delete: async (url) => held.delete(url),
      put: async (url) => {
        held.add(`https://farm.test${url}`);
      },
    });
    expect([...held]).toEqual([
      "https://farm.test/administrator",
      "https://farm.test/_next/static/app.js",
      `https://farm.test${SHELLS_FORGOTTEN_MARK}`,
    ]);
  });

  it("notes nothing for a page refused after the screens were forgotten", async () => {
    const { cache, held } = fakeCache();
    const result = await keep(cache, {
      urls: ["/admin", "/admin/business"],
      atOnce: 1,
      fetchPage: async (url) => {
        // Signed out after the first page: the server now refuses the rest.
        if (url === "/admin/business") {
          held.set(SHELLS_FORGOTTEN_MARK, "signed out");
          held.delete("/admin");
          held.delete(SHELLS_KEPT_MARK);
          return { status: 0, type: "opaqueredirect" } as unknown as Response;
        }
        return page(url);
      },
    });
    expect(result.kept).toBe(1);
    expect(held.has(SHELLS_KEPT_MARK)).toBe(false);
    expect(held.has("/admin/business")).toBe(false);
  });

  it("stops a run still under way when the screens are forgotten, and takes back what it put", async () => {
    const { cache, held } = fakeCache();
    let forget: () => void = () => undefined;
    const second = new Promise<void>((resolve) => {
      forget = resolve;
    });
    const result = keep(cache, {
      urls: ["/admin", "/admin/cattle", "/admin/garden"],
      atOnce: 1,
      fetchPage: async (url) => {
        // The person signs out while the second page is on its way.
        if (url === "/admin/cattle") {
          held.set(SHELLS_FORGOTTEN_MARK, "signed out");
          for (const key of [...held.keys()]) {
            if (key.startsWith("/admin")) held.delete(key);
          }
          forget();
        }
        return page(url);
      },
    });
    await second;
    await result;
    expect([...held.keys()].filter((key) => key.startsWith("/admin"))).toEqual([]);
  });
});

describe("opening a screen with no signal", () => {
  it("serves the plain copy for the same screen asked for with a query", async () => {
    const { cache } = fakeCache({ "/admin/log": "the log" });
    expect(await (await keptShellFor(cache, "/admin/log"))?.text()).toBe("the log");
  });

  it("serves a record's page from the one kept for its kind", async () => {
    const { cache } = fakeCache({ [`/admin/cattle/${SHELL_ID}`]: `cow ${SHELL_ID}` });
    const response = await keptShellFor(cache, `/admin/cattle/${A_COW}`);
    expect(response?.status).toBe(200);
    expect(response?.headers.get("content-type")).toContain("text/html");
    expect(await response?.text()).toBe(`cow ${A_COW}`);
  });

  it("has nothing for a screen that was never kept", async () => {
    const { cache } = fakeCache();
    expect(await keptShellFor(cache, "/admin/animals")).toBeUndefined();
    expect(await keptShellFor(cache, `/admin/cattle/${A_COW}`)).toBeUndefined();
  });
});
