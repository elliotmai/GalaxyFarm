import { describe, expect, it } from "vitest";

import { readText } from "../../../tools/workspace.js";

/**
 * The document is hydrated against server markup, and outside scripts change it
 * from outside React. See root-html-hydration.test.tsx for why the root <html>
 * must suppress the class Hive adds to it, and root-body-hydration.test.tsx for
 * why Hive's scripts must not be among the <body> children React hydrates.
 */
describe("root html element", () => {
  it("suppresses the hydration warning for the class Hive adds to it", () => {
    const layout = readText("apps/web/app/layout.tsx");
    // The element's own open tag: `<html` then its attributes, not the word in a comment.
    const openTag = /<html\s+lang=[\s\S]*?>/.exec(layout)?.[0] ?? "";
    expect(openTag).toContain("suppressHydrationWarning");
    expect(layout).toContain("hive-chrome.js");
  });

  it("suppresses the warning on <body> for attributes outside scripts put there", () => {
    const layout = readText("apps/web/app/layout.tsx");
    // The real open tag only: `<body` followed by whitespace, not the word in a comment.
    const openTag = /<body\s[^>]*>/.exec(layout)?.[0] ?? "";
    expect(openTag).toContain("suppressHydrationWarning");
  });

  it("loads Hive's scripts after hydration, not as raw <body> children", () => {
    const layout = readText("apps/web/app/layout.tsx");
    // A raw <script src=…hive…> in the JSX is a body child React hydrates.
    expect(layout).not.toMatch(/<script\s[^>]*hive\.flyingdoublemranch\.com/);
    const hiveScripts = layout.match(/<Script\s[^>]*hive\.flyingdoublemranch\.com[^>]*>/g) ?? [];
    expect(hiveScripts).toHaveLength(2);
    for (const tag of hiveScripts) {
      expect(tag).toContain('strategy="afterInteractive"');
    }
  });
});
