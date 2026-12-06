import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  // The app compiles JSX through Next's own pipeline; vitest has to be told
  // separately, or a .tsx test renders against an undefined React global.
  esbuild: { jsx: "automatic" },
  resolve: {
    alias: {
      // The app's own path alias, mirrored from apps/web/tsconfig.json. Vitest
      // resolves imports itself and does not read that file.
      // Forward slashes: a Windows path with backslashes does not resolve here.
      "@/": fileURLToPath(new URL("./apps/web/", import.meta.url)).replaceAll("\\", "/"),
    },
  },
  test: {
    include: [
      "tests/**/*.test.ts",
      "packages/**/tests/**/*.test.{ts,tsx}",
      "apps/web/tests/**/*.test.{ts,tsx}",
    ],
    exclude: ["**/node_modules/**", "**/.next/**", "**/dist/**", "apps/web/e2e/**"],
    environment: "node",
    // Only the design system needs a DOM. Everything else stays on node, which
    // is faster and keeps the domain honest about having no browser.
    environmentMatchGlobs: [
      ["packages/ui/**", "jsdom"],
      // Dexie needs structuredClone and an IndexedDB-shaped global; jsdom
      // supplies the former and fake-indexeddb is injected for the latter.
      ["packages/infrastructure/local/**", "jsdom"],
      // The app's client-side tests render hooks against the local store.
      ["apps/web/tests/**/*.test.tsx", "jsdom"],
    ],
    setupFiles: ["./tests/setup/dom.ts"],
    reporters: process.env["CI"] ? ["default", "github-actions"] : ["default"],
    coverage: {
      provider: "v8",
      reporter: ["text-summary", "lcov", "json-summary"],
      reportsDirectory: "coverage",
      include: [
        "tools/**/*.ts",
        "packages/*/src/**/*.{ts,tsx}",
        "packages/*/*/src/**/*.{ts,tsx}",
        "apps/web/lib/**/*.ts",
      ],
      exclude: ["**/index.ts", "**/*.d.ts", "**/tests/**"],
      // Thresholds fail the build (spec §11.1). They are deliberately set at
      // the current real coverage of the code that exists; raise them as the
      // domain packages fill in, never lower them to make a red build green.
      thresholds: {
        lines: 90,
        functions: 90,
        branches: 85,
        statements: 90,
      },
    },
  },
});
