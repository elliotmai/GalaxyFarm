import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { SYNCED_ENTITIES } from "@galaxy-farm/infra-db";

/**
 * A record goes to the server under the name useMutations is given, and the
 * server only knows its tables ("saleLots", not "SaleLot"). Sale prospects
 * shipped with type names and every change was refused (2026-12-22).
 */
describe("useMutations entity names", () => {
  it("every call names a table the server syncs", () => {
    const root = join(__dirname, "..");
    const files = execSync(`grep -rl "useMutations" app lib --include=*.tsx --include=*.ts`, {
      cwd: root,
    })
      .toString()
      .split("\n")
      .filter(Boolean);
    const bad: string[] = [];
    for (const file of files) {
      const text = readFileSync(join(root, file), "utf8");
      for (const m of text.matchAll(/useMutations<[^>]*>\(\s*"([^"]+)",\s*"([^"]+)"/g)) {
        if (!SYNCED_ENTITIES.includes(m[2] as string)) bad.push(`${file}: ${m[2]}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
