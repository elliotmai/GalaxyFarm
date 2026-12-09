import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin" }));

import {
  OpenSnapshotKeeper,
  QUIET_TO_SAVE_MS,
  SAVE_EVERY_MS,
} from "../app/_components/open-snapshot.js";
import {
  SNAPSHOT_MAX_AGE_MS,
  SNAPSHOT_MAX_HOLD_MS,
  SNAPSHOT_OVERLAY_ID,
  cleanSnapshotHtml,
  rememberPath,
  shouldPaint,
  snapshotBootScript,
  snapshotIndexKey,
  snapshotKey,
  snapshotKeysIn,
  snapshotScope,
  takeSnapshot,
} from "../lib/open-snapshot.js";
import { DEVICE_FIRST_SURFACES, opensFromDevice } from "../lib/sw-contract.js";

/**
 * Opening on the last screen instead of a skeleton (lib/open-snapshot.ts).
 *
 * What Eli saw was the app "loading from scratch" on every open: the cached
 * document arrived at once, then a second or more of gray bars while the
 * phone booted the app and read the local store. These pin the three halves
 * of the fix: what is saved, what is painted, and when it is lifted.
 */

const scope = snapshotScope("admin", "01OWNER");

function surface(html: string): HTMLElement {
  const element = document.createElement("div");
  element.setAttribute("data-surface", "admin");
  element.innerHTML = html;
  document.body.appendChild(element);
  return element;
}

function runBootScript(): void {
  // The real string, run the way the browser runs an inline script.
  new Function(snapshotBootScript(scope))();
}

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = "";
  // The picture mounts on <html>, outside what is cleared above.
  document.getElementById(SNAPSHOT_OVERLAY_ID)?.remove();
  window.history.replaceState(null, "", "/admin");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("what is saved", () => {
  it("saves a settled screen", () => {
    const element = surface("<h1>Today</h1><p>3 chores left</p>");
    const snapshot = takeSnapshot(element, "/admin", 1000);
    expect(snapshot?.html).toContain("3 chores left");
    expect(snapshot?.path).toBe("/admin");
  });

  it("never saves a skeleton, which would paint the very thing this skips", () => {
    const element = surface('<div role="status" aria-busy="true">Loading…</div>');
    expect(takeSnapshot(element, "/admin", 1000)).toBeUndefined();
  });

  it("drops scripts and ids so the picture cannot clash with the live page", () => {
    const html = cleanSnapshotHtml(
      '<label for="tag">Tag</label><input id="tag"><script>alert(1)</script><p aria-describedby="x">ok</p>',
    );
    expect(html).not.toContain("<script");
    expect(html).not.toContain('id="tag"');
    expect(html).not.toContain('for="tag"');
    expect(html).not.toContain("aria-describedby");
    expect(html).toContain("ok");
  });

  it("renames the picture's main and surface so there is only ever one of each", () => {
    const html = cleanSnapshotHtml(
      '<div data-surface="admin" data-theme="flying-day"><main class="x">Today</main></div>',
    );
    expect(html).not.toMatch(/<main/);
    expect(html).not.toContain(' data-surface="');
    expect(html).toContain('data-snapshot-surface="admin"');
    expect(html).toContain('<div class="x">Today</div>');
  });

  it("keeps the last few screens, so the start page keeps its copy", () => {
    let index: readonly string[] = [];
    const evicted: string[] = [];
    for (const path of [
      "/admin",
      "/admin/cattle",
      "/admin/feed",
      "/admin/cattle",
      "/admin/map",
      "/admin/log",
    ]) {
      const next = rememberPath(index, path, 4);
      index = next.index;
      evicted.push(...next.evict);
    }
    expect(index).toEqual(["/admin/log", "/admin/map", "/admin/cattle", "/admin/feed"]);
    expect(evicted).toEqual(["/admin"]);
    expect(rememberPath("garbage", "/admin").index).toEqual(["/admin"]);
  });

  it("finds every snapshot key for sign-out, and nothing else", () => {
    localStorage.setItem(snapshotKey(scope, "/admin"), "{}");
    localStorage.setItem(snapshotIndexKey(scope), "[]");
    localStorage.setItem("gf:sync-cursors", "{}");
    expect(snapshotKeysIn(localStorage).sort()).toEqual(
      [snapshotIndexKey(scope), snapshotKey(scope, "/admin")].sort(),
    );
  });
});

describe("what is painted", () => {
  const fresh = { path: "/admin", at: 1_000, html: "<p>x</p>" };

  it("paints a recent copy of the same screen", () => {
    expect(shouldPaint(fresh, "/admin", 2_000)).toBe(true);
  });

  it("does not paint another screen's copy, an old one, or one from the future", () => {
    expect(shouldPaint(fresh, "/admin/cattle", 2_000)).toBe(false);
    expect(shouldPaint(fresh, "/admin", 1_000 + SNAPSHOT_MAX_AGE_MS)).toBe(false);
    expect(shouldPaint(fresh, "/admin", 500)).toBe(false);
    expect(shouldPaint(undefined, "/admin", 2_000)).toBe(false);
  });

  it("the inline script paints the stored copy over the page, hidden from assistive tech", () => {
    localStorage.setItem(
      snapshotKey(scope, "/admin"),
      JSON.stringify({ path: "/admin", at: Date.now(), html: "<p>Rosie needs feeding</p>" }),
    );
    runBootScript();
    const overlay = document.getElementById(SNAPSHOT_OVERLAY_ID);
    expect(overlay?.textContent).toContain("Rosie needs feeding");
    expect(overlay?.getAttribute("aria-hidden")).toBe("true");
    expect(overlay?.firstElementChild?.hasAttribute("inert")).toBe(true);
  });

  it("the inline script paints nothing for somebody else's copy", () => {
    localStorage.setItem(
      snapshotKey(snapshotScope("admin", "01SOMEONE-ELSE"), "/admin"),
      JSON.stringify({ path: "/admin", at: Date.now(), html: "<p>not yours</p>" }),
    );
    runBootScript();
    expect(document.getElementById(SNAPSHOT_OVERLAY_ID)).toBeNull();
  });

  it("mounts the picture on <html>, leaving <body>'s children as React rendered them", () => {
    localStorage.setItem(
      snapshotKey(scope, "/admin"),
      JSON.stringify({ path: "/admin", at: Date.now(), html: "<p>Rosie</p>" }),
    );
    // What the server rendered: the surface, then the trailing scripts.
    const react = surface("<p>live</p>");
    const trailing = document.createElement("script");
    document.body.appendChild(trailing);
    const before = [...document.body.children];

    runBootScript();

    const overlay = document.getElementById(SNAPSHOT_OVERLAY_ID);
    expect(overlay?.parentElement).toBe(document.documentElement);
    expect([...document.body.children]).toEqual(before);
    expect(document.body.contains(react)).toBe(true);
  });

  it("the inline script survives junk in storage", () => {
    localStorage.setItem(snapshotKey(scope, "/admin"), "{not json");
    expect(() => runBootScript()).not.toThrow();
    expect(document.getElementById(SNAPSHOT_OVERLAY_ID)).toBeNull();
  });

  it("a touch lifts the picture at once", () => {
    localStorage.setItem(
      snapshotKey(scope, "/admin"),
      JSON.stringify({ path: "/admin", at: Date.now(), html: "<p>x</p>" }),
    );
    runBootScript();
    document.getElementById(SNAPSHOT_OVERLAY_ID)?.dispatchEvent(new Event("pointerdown"));
    expect(document.getElementById(SNAPSHOT_OVERLAY_ID)).toBeNull();
  });
});

describe("when it is lifted, and when it is saved", () => {
  function paint(): void {
    localStorage.setItem(
      snapshotKey(scope, "/admin"),
      JSON.stringify({
        path: "/admin",
        at: Date.now(),
        html: '<div data-surface="admin"><p>old</p></div>',
      }),
    );
    runBootScript();
  }

  it("stays up while the real page is still loading, and lifts once it has its data", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 0),
    );
    const live = surface('<div aria-busy="true">Loading…</div>');
    paint();
    render(<OpenSnapshotKeeper surface="admin" scope={scope} />);

    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(document.getElementById(SNAPSHOT_OVERLAY_ID)).not.toBeNull();

    live.innerHTML = "<p>3 chores left</p>";
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(document.getElementById(SNAPSHOT_OVERLAY_ID)).toBeNull();
    vi.unstubAllGlobals();
  });

  it("never holds the picture up forever", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 0),
    );
    surface('<div aria-busy="true">Loading…</div>');
    paint();
    render(<OpenSnapshotKeeper surface="admin" scope={scope} />);
    await act(() => vi.advanceTimersByTimeAsync(SNAPSHOT_MAX_HOLD_MS + 1_000));
    expect(document.getElementById(SNAPSHOT_OVERLAY_ID)).toBeNull();
    vi.unstubAllGlobals();
  });

  it("keeps the copy current without waiting to be put away", async () => {
    // Inside Hive on an iPhone, closing Hive may never tell the framed page it
    // is hidden, and opens last a few seconds: the copy has to exist already.
    vi.useFakeTimers();
    const live = surface('<main><div aria-busy="true">Loading…</div></main>');
    render(<OpenSnapshotKeeper surface="admin" scope={scope} />);
    const stored = () =>
      (JSON.parse(localStorage.getItem(snapshotKey(scope, "/admin")) ?? "{}") as { html?: string })
        .html;

    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(stored()).toBeUndefined();

    live.querySelector("main")!.innerHTML = "<p>3 chores left</p>";
    await act(() => vi.advanceTimersByTimeAsync(QUIET_TO_SAVE_MS + 100));
    expect(stored()).toContain("3 chores left");

    live.querySelector("main")!.innerHTML = "<p>2 chores left</p>";
    await act(() => vi.advanceTimersByTimeAsync(SAVE_EVERY_MS + 100));
    expect(stored()).toContain("2 chores left");
  });

  it("saves the screen when the app is put away, keyed to the person", () => {
    surface("<p>Two heifers in heat</p>");
    render(<OpenSnapshotKeeper surface="admin" scope={scope} />);
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });

    const stored = JSON.parse(localStorage.getItem(snapshotKey(scope, "/admin")) ?? "{}") as {
      html?: string;
    };
    expect(stored.html).toContain("Two heifers in heat");
    expect(JSON.parse(localStorage.getItem(snapshotIndexKey(scope)) ?? "[]")).toEqual(["/admin"]);
  });
});

describe("which pages open from the device", () => {
  it("covers every signed-in surface", () => {
    for (const prefix of DEVICE_FIRST_SURFACES) {
      expect(opensFromDevice(prefix)).toBe(true);
      expect(opensFromDevice(`${prefix}/anything`)).toBe(true);
    }
  });

  it("leaves the public site and look-alike paths on the network", () => {
    expect(opensFromDevice("/")).toBe(false);
    expect(opensFromDevice("/login")).toBe(false);
    expect(opensFromDevice("/administrator")).toBe(false);
    expect(opensFromDevice("/accounts")).toBe(false);
  });
});
