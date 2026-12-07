import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { describe, expect, it } from "vitest";

import { BAR } from "@/app/(admin)/_components/nav-groups";
import { parentOf } from "@/app/(admin)/_components/nav-up";

/**
 * Every page has a way up, or it is a room (redesign: back path).
 *
 * The rule is enforced on the routes themselves, not on the pages that happen
 * to be checked by hand: every `page.tsx` under `app/` is listed, its dynamic
 * segments are filled with a sample id, and the result must either be one of
 * the front doors (the four rooms, and the front page of each surface) or name
 * a parent that is itself a page. A new route that forgets its parent fails
 * here before anyone taps it.
 */

const APP = existsSync(join(process.cwd(), "app"))
  ? join(process.cwd(), "app")
  : join(process.cwd(), "apps/web/app");

const SAMPLE: Readonly<Record<string, string>> = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
  token: "sampletoken",
  form: "sampleform",
};

function pagesUnder(dir: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      found.push(...pagesUnder(path));
    } else if (name === "page.tsx") {
      found.push(path);
    }
  }
  return found;
}

/** An address for a page file: route groups dropped, dynamic segments filled. */
function addressOf(file: string): string {
  const parts = relative(APP, file).split(sep).slice(0, -1);
  const segments = parts
    .filter((part) => !(part.startsWith("(") && part.endsWith(")")))
    .map((part) => {
      const dynamic = /^\[(\w+)\]$/.exec(part);
      if (dynamic === null) return part;
      const value = SAMPLE[dynamic[1]!];
      if (value === undefined) throw new Error(`No sample for [${dynamic[1]}] in ${file}`);
      return value;
    });
  return `/${segments.join("/")}`.replace(/\/$/, "") || "/";
}

const ROUTES = pagesUnder(APP).map(addressOf).sort();
const ROUTE_SET = new Set(ROUTES);

/** The four rooms, and the front door of each surface outside the rail. */
const ROOMS = new Set<string>([
  ...BAR.map((destination) => destination.href),
  "/",
  "/login",
  "/book",
  "/account",
  "/kiosk",
  "/sitter",
  "/breeder",
]);

describe("every route has a way up", () => {
  it("finds the pages it is about", () => {
    // Guards the enumeration: a glob that silently matched nothing would pass
    // every other test in this file.
    expect(ROUTES.length).toBeGreaterThan(90);
    expect(ROUTE_SET.has("/admin/cattle/" + SAMPLE.id)).toBe(true);
    expect(ROUTE_SET.has("/account/animals/" + SAMPLE.id + "/edit")).toBe(true);
  });

  for (const route of ROUTES) {
    if (ROOMS.has(route)) {
      it(`${route} is a room, so it has no way up`, () => {
        expect(parentOf(route)).toBeUndefined();
      });
      continue;
    }

    it(`${route} names a parent page that exists`, () => {
      const parent = parentOf(route);
      expect(parent, `no way up from ${route}`).toBeDefined();
      expect(
        ROUTE_SET.has(parent!.href),
        `${route} climbs to ${parent!.href}, which is not a page`,
      ).toBe(true);
      expect(parent!.label.trim().length, `${route} has no label`).toBeGreaterThan(0);
    });
  }
});

describe("the cases that are decided, not derived", () => {
  it("sends the log and Settings to Today, and the gear's pages to Settings", () => {
    expect(parentOf("/admin/log")).toEqual({ href: "/admin", label: "Today" });
    expect(parentOf("/admin/settings")).toEqual({ href: "/admin", label: "Today" });
    expect(parentOf("/admin/settings/trash")).toEqual({
      href: "/admin/settings",
      label: "Settings",
    });
  });

  it("walks a customer's cow back to her list, not to the front door", () => {
    expect(parentOf(`/account/animals/${SAMPLE.id}/edit`)?.href).toBe("/account/animals");
    expect(parentOf("/account/animals")?.href).toBe("/account");
  });

  it("gives a kiosk board its kiosk, and the sign-up page the sign-in", () => {
    expect(parentOf("/kiosk/pen-board")).toEqual({ href: "/kiosk", label: "Kiosks" });
    expect(parentOf("/signup")).toEqual({ href: "/login", label: "Sign in" });
    expect(parentOf(`/invite/${SAMPLE.token}`)).toEqual({ href: "/login", label: "Sign in" });
  });

  it("keeps a record under the list that owns it", () => {
    expect(parentOf(`/admin/cattle/${SAMPLE.id}`)?.href).toBe("/admin/cattle");
  });
});
