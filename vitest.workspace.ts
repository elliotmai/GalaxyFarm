import { defineWorkspace } from "vitest/config";

/**
 * Two projects, one per environment. This replaces `environmentMatchGlobs`,
 * which Vitest 2 matches by resolving each pattern to an absolute path with
 * Node's `path.resolve`. On Windows that turns the pattern into backslashes,
 * which micromatch reads as escape characters, so no file ever matched and
 * every .tsx suite ran under `node` with an empty document. A project's
 * `environment` has no such path step, so it behaves the same on Windows and
 * on Linux CI.
 *
 * Each project extends the root config (aliases, setup file, reporters,
 * coverage). Keep the two include lists disjoint: a file in both would run
 * twice.
 */
const domGlobs = [
  // The design system needs a DOM.
  "packages/ui/**/*.test.{ts,tsx}",
  // Dexie needs structuredClone and an IndexedDB-shaped global; jsdom
  // supplies the former and fake-indexeddb is injected for the latter.
  "packages/infrastructure/local/**/*.test.{ts,tsx}",
  // The app's client-side tests render components and hooks.
  "apps/web/tests/**/*.test.tsx",
];

const shared = {
  exclude: ["**/node_modules/**", "**/.next/**", "**/dist/**", "apps/web/e2e/**"],
};

export default defineWorkspace([
  {
    extends: "./vitest.config.ts",
    test: {
      name: "node",
      environment: "node",
      ...shared,
      include: [
        "tests/**/*.test.ts",
        "packages/**/tests/**/*.test.{ts,tsx}",
        "apps/web/tests/**/*.test.{ts,tsx}",
      ],
      exclude: [...shared.exclude, ...domGlobs],
    },
  },
  {
    extends: "./vitest.config.ts",
    test: {
      name: "jsdom",
      environment: "jsdom",
      ...shared,
      include: domGlobs,
      resolve: { dedupe: ["react", "react-dom"] },
    },
  },
]);
