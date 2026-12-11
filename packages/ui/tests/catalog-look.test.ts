import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * The stock catalog look (packages/ui/src/tokens/catalog.css) is applied only
 * inside Today, on the day palette, so every rule has to say so. A rule that is
 * not led by the catalog attribute would restyle the rail, the kiosk or another
 * screen. The colours the look declares are read from the sheet itself, so a
 * change to the sheet is what the contrast checks see.
 */

// Read from the working directory the suite runs in (the repo root), as the
// other guards do; the test environment does not give import.meta a file URL.
const css = readFileSync(join(process.cwd(), "packages/ui/src/tokens/catalog.css"), "utf8");
const theme = readFileSync(join(process.cwd(), "packages/ui/src/tokens/theme.css"), "utf8");

const SCOPE = '[data-look="catalog"]';
const DAY = `[data-theme="flying-day"] ${SCOPE}`;
// The two rules that paint the desk on the root and the html ground. They name
// the scope inside :has(), which is the only way to reach an ancestor from here.
const DESK_ROOT = '[data-theme="flying-day"]:has([data-look="catalog"])';
const ROOT_RULES = new Set([
  DESK_ROOT,
  'html:has([data-theme="flying-day"] [data-look="catalog"])',
]);

// The two forms of the cover, as the media queries that switch them.
const COMPACT = "@media (max-width: 79.99rem)";
const FULL = "@media (min-width: 80rem)";
const PRINT = "@media print";

interface Rule {
  readonly selectors: readonly string[];
  readonly body: string;
  /** The at-rule preludes this rule sits inside, outermost first. */
  readonly media: readonly string[];
}

/** Every leaf rule (a block with no block inside it), comments removed, with the at-rules it sits in. */
function rules(source: string): Rule[] {
  const stripped = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const found: Rule[] = [];
  const stack: { prelude: string; isAt: boolean }[] = [];
  let buffer = "";
  for (const char of stripped) {
    if (char === "{") {
      stack.push({ prelude: buffer.trim(), isAt: buffer.trim().startsWith("@") });
      buffer = "";
    } else if (char === "}") {
      const frame = stack.pop();
      if (frame === undefined) throw new Error("unbalanced braces in catalog.css");
      if (!frame.isAt) {
        const media = stack.filter((outer) => outer.isAt).map((outer) => outer.prelude);
        found.push({ selectors: splitTopLevel(frame.prelude), body: buffer, media });
      }
      buffer = "";
    } else {
      buffer += char;
    }
  }
  if (stack.length !== 0) throw new Error("unbalanced braces in catalog.css");
  return found;
}

/** Splits a selector list on commas that are not inside parentheses, brackets or quotes. */
function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let level = 0;
  let current = "";
  let quote = false;
  for (const char of text) {
    if (char === '"') quote = !quote;
    if (!quote && (char === "(" || char === "[")) level += 1;
    if (!quote && (char === ")" || char === "]")) level -= 1;
    if (char === "," && level === 0 && !quote) {
      parts.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  parts.push(current.trim());
  return parts.filter((part) => part !== "");
}

/** The value of a custom property declared in a rule body, as a hex colour. */
function hexFor(name: string, source: string): string {
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(source);
  if (match === null) throw new Error(`--${name} is not a hex colour in the source`);
  return match[1]!.toLowerCase();
}

/** WCAG relative luminance and contrast ratio. */
function luminance(hex: string): number {
  const value = hex.replace("#", "");
  const channels = [0, 2, 4].map((at) => parseInt(value.slice(at, at + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** The first leaf rule, inside the given at-rule (or outside any), that names the selector. */
function ruleFor(list: readonly Rule[], selector: string, media: string | undefined): Rule {
  const found = list.find(
    (rule) =>
      rule.selectors.includes(selector) &&
      (media === undefined ? rule.media.length === 0 : rule.media.includes(media)),
  );
  if (found === undefined) throw new Error(`no rule for ${selector} in ${media ?? "the base"}`);
  return found;
}

const all = rules(css);
const compact = all.filter((rule) => rule.media.includes(COMPACT));
const full = all.filter((rule) => rule.media.includes(FULL));
const print = all.filter((rule) => rule.media.includes(PRINT));

describe("catalog.css scope", () => {
  it("has no rule that is not led by the catalog scope or the day scope", () => {
    expect(all.length).toBeGreaterThan(20);
    const outside = all.flatMap((rule) =>
      rule.selectors.filter(
        (selector) =>
          !selector.startsWith(SCOPE) && !selector.startsWith(DAY) && !ROOT_RULES.has(selector),
      ),
    );
    expect(outside).toEqual([]);
  });

  it("allows the :has() root rules and nothing else that names the scope from above", () => {
    const fromAbove = all
      .flatMap((rule) => rule.selectors)
      .filter((selector) => selector.includes(":has("));
    expect(fromAbove.every((selector) => ROOT_RULES.has(selector))).toBe(true);
  });

  it("keeps colour and depth out of the structure block, so a night surface keeps its own", () => {
    // An ear tag is a physical object, the same on either palette, so its colours are structure.
    const structure = all.filter(
      (rule) =>
        rule.selectors.every((s) => s.startsWith(SCOPE)) &&
        !rule.selectors.some((s) => s.includes(".look-tag-shape")),
    );
    const painted = structure.filter((rule) =>
      /(^|[\s;{])(color|background-color|background-image|box-shadow)\s*:/.test(rule.body),
    );
    expect(painted.map((rule) => rule.selectors[0])).toEqual([]);
  });

  it("covers reduced motion, and the print block removes the desk, the cover fill, the grain and the shadows", () => {
    expect(css).toContain("prefers-reduced-motion: no-preference");
    expect(print.length).toBeGreaterThan(0);
    const cover = print.find((rule) => rule.selectors.some((s) => s.endsWith(".look-cover")));
    expect(cover?.body).toMatch(/box-shadow:\s*none/);
    expect(cover?.body).toMatch(/background(-color)?:\s*(none|transparent)/);
    const sheet = print.find((rule) => rule.selectors.some((s) => s.endsWith(".look-sheet")));
    expect(sheet?.body).toMatch(/box-shadow:\s*none/);
    expect(sheet?.body).toMatch(/background-image:\s*none/);
    const tagHole = print.find((rule) =>
      rule.selectors.some((s) => s.endsWith(".look-tag-shape::before")),
    );
    expect(tagHole?.body).toMatch(/box-shadow:\s*none/);
  });

  it("never overrides the action colour, which links and the progress fill read", () => {
    expect(css).not.toMatch(/--gf-action\s*:/);
  });

  it("has no ink button: the main action is the navy one", () => {
    expect(css).not.toMatch(/gf-ink-button/);
  });
});

describe("the cover's two forms", () => {
  it("keeps the compact band under a max-width 80rem query, so the phone form is not deleted by accident", () => {
    const block = /@media \(max-width: 79\.99rem\) \{([\s\S]*?)\n\}/.exec(css);
    expect(block).not.toBeNull();
    expect(block![1]).toMatch(/\[data-look="catalog"\] \.look-cover \{\s*display: grid;/);
    expect(block![1]).toMatch(/\.look-figure-num/);
  });

  it("hides the greeting and the double rule in the compact band", () => {
    const hidden = compact.find((rule) => rule.selectors.some((s) => s.endsWith(".look-greeting")));
    expect(hidden?.selectors).toContain(`${SCOPE} .look-rule-double`);
    expect(hidden?.body).toMatch(/display:\s*none/);
  });

  it("reserves two lines for the weather in the compact band, so its arrival moves nothing", () => {
    const weather = compact.find((rule) => rule.selectors.some((s) => s.endsWith(".look-weather")));
    expect(weather?.body).toMatch(/min-height:\s*2\.4em/);
  });

  it("keeps the figures strip at the compact padding, with each figure at least as wide as its caption", () => {
    const figures = compact.find((rule) => rule.selectors.some((s) => s.endsWith(".look-figures")));
    expect(figures?.body).toMatch(/padding:\s*4px 0 4px/);
    expect(figures?.body).toMatch(/minmax\(max-content, 1fr\)/);
  });

  it("keeps the full cover from 80rem up, with the figures sheet lying over it", () => {
    const figures = ruleFor(full, `${DAY} .look-figures`, FULL);
    expect(figures.body).toMatch(/margin-top:\s*-28px/);
  });

  it("keeps each form's figures overlap inside that form's cover padding, so the sheet covers no text", () => {
    const bottom = (body: string) =>
      Number(/padding:\s*[\d.]+px\s+[\d.]+px\s+([\d.]+)px/.exec(body)![1]);
    const overlap = (body: string) => Number(/margin-top:\s*-([\d.]+)px/.exec(body)![1]);
    const coverCompact = ruleFor(compact, `${SCOPE} .look-cover`, COMPACT);
    const coverFull = ruleFor(all, `${SCOPE} .look-cover`, undefined);
    const figuresCompact = ruleFor(all, `${DAY} .look-figures`, undefined);
    const figuresFull = ruleFor(full, `${DAY} .look-figures`, FULL);
    expect(overlap(figuresCompact.body)).toBeLessThanOrEqual(bottom(coverCompact.body));
    expect(overlap(figuresFull.body)).toBeLessThanOrEqual(bottom(coverFull.body));
  });
});

describe("catalog tick boxes", () => {
  it("leaves the action's ink to the tick box's own colour rule, not the base tick box", () => {
    const baseTick = all.filter((rule) => rule.selectors.includes(`${DAY} .look-tick-box`));
    expect(baseTick.some((rule) => /(^|[\s;{])color\s*:/.test(rule.body))).toBe(false);
    const doneTick = all.find((rule) => rule.selectors.includes(`${DAY} .look-tick-box.bg-action`));
    expect(doneTick?.body).toMatch(/color:\s*var\(--gf-action-ink\)/);
  });
});

describe("catalog palette contrast", () => {
  const root = all.find((rule) => rule.selectors.includes(DESK_ROOT))!;
  const desk = hexFor("look-desk", root.body);
  const paper = hexFor("look-paper", root.body);
  const ink = hexFor("look-ink", root.body);
  const muted = hexFor("look-muted", root.body);
  const danger = hexFor("look-danger", root.body);
  const paperInk = hexFor("look-paper-ink", root.body);
  const cover = hexFor("look-cover", root.body);
  const coverDate = hexFor("look-cover-date", root.body);
  const action = hexFor("gf-action", theme);
  const actionInk = hexFor("gf-action-ink", theme);

  it("holds ink and muted text on the desk at 4.5:1", () => {
    expect(contrast(ink, desk)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(muted, desk)).toBeGreaterThanOrEqual(4.5);
  });

  it("holds ink and muted text on a sheet at 4.5:1", () => {
    expect(contrast(ink, paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(muted, paper)).toBeGreaterThanOrEqual(4.5);
  });

  it("holds danger, the late red, on the desk and on a sheet at 4.5:1", () => {
    expect(contrast(danger, desk)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(danger, paper)).toBeGreaterThanOrEqual(4.5);
  });

  it("holds the paper title and the date line on the navy cover at 4.5:1", () => {
    expect(contrast(paperInk, cover)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(coverDate, cover)).toBeGreaterThanOrEqual(4.5);
  });

  it("holds the paper text of the navy button at 4.5:1", () => {
    expect(contrast(paperInk, action)).toBeGreaterThanOrEqual(4.5);
  });

  it("holds the ink edge of the quiet button on a sheet at 3:1", () => {
    expect(contrast(ink, paper)).toBeGreaterThanOrEqual(3);
  });

  it("holds the navy action on a sheet at 4.5:1", () => {
    expect(contrast(action, paper)).toBeGreaterThanOrEqual(4.5);
  });

  it("holds the done tick's tick on its navy fill at 3:1 (a non-text state)", () => {
    expect(contrast(actionInk, action)).toBeGreaterThanOrEqual(3);
  });

  it("holds the disabled navy button's text on its muted fill at 4.5:1", () => {
    expect(contrast(paperInk, muted)).toBeGreaterThanOrEqual(4.5);
  });
});
