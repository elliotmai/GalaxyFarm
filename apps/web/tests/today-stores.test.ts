import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { TODAY_STORES } from "../lib/today-stores.js";

/**
 * Today waits for every store it reads before it draws (`useStoresReady`), so
 * the first paint is the finished one. A store read by Today's hooks but
 * missing from `TODAY_STORES` brings back the jump this exists to remove: the
 * screen draws, then redraws when that read lands. These are the files whose
 * reads make up the Today screen.
 */
const TODAY_FILES = [
  "app/(admin)/admin/_components/dashboard.tsx",
  "app/(admin)/admin/_components/chores-card.tsx",
  "app/(admin)/admin/_components/calving-watch-card.tsx",
  "app/(admin)/admin/_components/weaning-card.tsx",
  "app/(admin)/admin/cattle/group/_components/use-group.ts",
  "lib/use-weather-chores.ts",
  "lib/use-frost-dates.ts",
  "lib/use-due-list.ts",
  "lib/use-calendar-sources.ts",
  "lib/local/use-gestation-days.ts",
];

describe("the stores Today waits for", () => {
  it("include every store Today's own reads use", () => {
    const read = new Set<string>();
    for (const file of TODAY_FILES) {
      const source = readFileSync(join(__dirname, "..", file), "utf8");
      for (const match of source.matchAll(/useRecords<[^>]+>\(\s*"([a-zA-Z]+)"/g)) {
        read.add(match[1]!);
      }
    }
    expect(read.size).toBeGreaterThan(10);
    const missing = [...read].filter(
      (store) => !(TODAY_STORES as readonly string[]).includes(store),
    );
    expect(missing).toEqual([]);
  });
});
