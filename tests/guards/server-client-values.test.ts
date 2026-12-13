import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * A server component must not take a constant from a "use client" file.
 *
 * The bug this exists for was on every admin page. The admin layout, a server
 * component, drew `<script>` with text imported from `lib/appearance.ts`,
 * which is a client file. On the server that import is the string. In the page
 * data sent to the browser it is not: it is a reference the browser fills in
 * once the client file's chunk has loaded. Until then the element that holds
 * it is a child React has to wait for, React replays the element around such a
 * child, and replaying an element while hydrating is React error #418. The
 * whole document was redrawn, and the picture the app opens with was dropped,
 * on some opens and not on others, depending on which chunk landed first.
 *
 * Nothing warns about it: types, lint and the server render are all happy,
 * and in development the chunks load in a different order. So it is checked
 * here, by name. A constant spelled `LIKE_THIS` imported into a file that is
 * not a client file has to come from a file that is not one either. Components
 * and hooks are meant to cross that line; values are not.
 *
 * shortcut: only `@/` and relative imports are followed, and only names in
 * capitals; widen it if a package's client file or a camelCase value bites.
 */

const ROOT = process.cwd();
const WEB = join(ROOT, "apps/web");

function sourceFiles(dir: string, found: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sourceFiles(path, found);
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) found.push(path);
  }
  return found;
}

/** Whether a file opens with the "use client" directive. */
function isClient(source: string): boolean {
  return /^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*["']use client["']/.test(source);
}

function resolve(from: string, specifier: string): string | undefined {
  const base = specifier.startsWith("@/")
    ? join(WEB, specifier.slice(2))
    : specifier.startsWith(".")
      ? join(dirname(from), specifier)
      : undefined;
  if (base === undefined) return undefined;
  const bare = base.replace(/\.js$/, "");
  return [`${bare}.ts`, `${bare}.tsx`, join(bare, "index.ts"), join(bare, "index.tsx")].find(
    (candidate) => existsSync(candidate),
  );
}

/** `import { A, B as C } from "x"`: the capitals-only names and where they come from. */
function constantImports(source: string): { name: string; specifier: string }[] {
  const found: { name: string; specifier: string }[] = [];
  for (const [, names, specifier] of source.matchAll(
    /import\s+(?!type\b)\{([^}]*)\}\s+from\s+["']([^"']+)["']/g,
  )) {
    for (const part of (names as string).split(",")) {
      const name =
        part
          .trim()
          .split(/\s+as\s+/)[0]
          ?.trim() ?? "";
      if (/^[A-Z][A-Z0-9_]+$/.test(name)) {
        found.push({ name, specifier: specifier as string });
      }
    }
  }
  return found;
}

describe("values across the server and client line", () => {
  it("no server file takes a constant from a client file", () => {
    const clientness = new Map<string, boolean>();
    const client = (path: string) => {
      if (!clientness.has(path)) clientness.set(path, isClient(readFileSync(path, "utf8")));
      return clientness.get(path) === true;
    };

    const offenders: string[] = [];
    for (const file of sourceFiles(join(WEB, "app"))) {
      const source = readFileSync(file, "utf8");
      if (isClient(source)) continue;
      for (const { name, specifier } of constantImports(source)) {
        const target = resolve(file, specifier);
        if (target !== undefined && client(target)) {
          offenders.push(`${relative(ROOT, file)}: ${name} from ${specifier}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("knows a client file when it sees one", () => {
    expect(isClient('"use client";\n\nimport x from "y";')).toBe(true);
    expect(isClient("// a note\n'use client'\n")).toBe(true);
    expect(isClient('import x from "y";\nconst s = "use client";')).toBe(false);
    expect(constantImports('import { A_B, Thing, useIt, type T_T } from "@/x";')).toEqual([
      { name: "A_B", specifier: "@/x" },
    ]);
  });
});
