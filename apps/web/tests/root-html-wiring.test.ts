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
    // Nor a next/script tag: those append to <body> while it hydrates.
    expect(layout).not.toMatch(/<Script\s[^>]*hive\.flyingdoublemranch\.com/);
    expect(layout).toContain("<HiveScripts />");
    const loader = readText("apps/web/app/_components/hive-scripts.tsx");
    expect(loader).toContain("hive.flyingdoublemranch.com");
    expect(loader).toContain("hive-track.js");
    expect(loader).toContain("hive-chrome.js");
    // Added to <head>, and only once the page has finished loading.
    expect(loader).toContain("document.head.appendChild");
    expect(loader).toContain('"load"');
  });
});
