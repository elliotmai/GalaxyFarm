import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { GROUP_SERVICES } from "@galaxy-farm/module-cattle";

/**
 * CATTLE-R29: no more than five choices at once on the old hand's screens
 * (his link and the barn tablet). A list of the farm's own things (tanks,
 * flocks, owners) is as long as the farm makes it; what is held here is every
 * list the code itself writes out.
 */
const LIMIT = 5;

const app = fileURLToPath(new URL("../app/", import.meta.url));

function screens(dir: string): { path: string; source: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return screens(path);
    return entry.name.endsWith(".tsx") ? [{ path, source: readFileSync(path, "utf8") }] : [];
  });
}

const sources = [join(app, "(breeder)"), join(app, "(kiosk)")].flatMap(screens);

/** How many entries a list written out in the source holds. */
function entries(body: string): number {
  if (!body.includes("\n")) return body.split(",").filter((part) => part.trim() !== "").length;
  // One entry a line, or one object opening a line, at the list's own indent.
  return body.split(/\r?\n/).filter((line) => /^ {2}[^\s}\])]/.test(line)).length;
}

/** Every list a file names in capitals: `const NAME = [ … ]`. */
function namedLists(source: string): Map<string, number> {
  const found = new Map<string, number>();
  for (const match of source.matchAll(
    /^const ([A-Z][A-Z_]+)(?:: [^=]+)? = \[([\s\S]*?)\](?: as const)?;/gm,
  )) {
    found.set(match[1] ?? "", entries(match[2] ?? ""));
  }
  return found;
}

describe("the old hand's choices (CATTLE-R29)", () => {
  it("reads his link and the barn tablet", () => {
    expect(sources.length).toBeGreaterThan(10);
    expect(namedLists("const STEPS = [1, 6, 12] as const;").get("STEPS")).toBe(3);
    expect(
      namedLists('const PAGES = [\n  { a: "1" },\n  {\n    a: "2",\n  },\n] as const;').get(
        "PAGES",
      ),
    ).toBe(2);
  });

  it("names no list of its own longer than five", () => {
    const long = sources.flatMap(({ path, source }) =>
      [...namedLists(source)]
        .filter(([, count]) => count > LIMIT)
        .map(([name, count]) => `${path}: ${name} holds ${count}`),
    );
    expect(long).toEqual([]);
  });

  it("writes out no option list longer than five", () => {
    const long = sources.flatMap(({ path, source }) =>
      [...source.matchAll(/options=\{\[([\s\S]*?)\]\}/g)]
        .map((match) => (match[1] ?? "").split("value:").length - 1)
        .filter((count) => count > LIMIT)
        .map((count) => `${path}: an option list holds ${count}`),
    );
    expect(long).toEqual([]);
  });

  it("offers what the farm does for a group as five choices or fewer", () => {
    // The one fixed list his link draws from another package (the group's service).
    const drawn = sources.flatMap(({ source }) =>
      [...source.matchAll(/options=\{([A-Z][A-Z_]+)\.map/g)].map((match) => match[1]),
    );
    expect([...new Set(drawn)]).toEqual(["GROUP_SERVICES"]);
    expect(GROUP_SERVICES.length).toBeLessThanOrEqual(LIMIT);
  });
});
