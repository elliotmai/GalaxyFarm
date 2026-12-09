import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The root `<html>` element may carry a class that an outside script adds
 * before React hydrates. Hive's hive-chrome.js does exactly that when it answers
 * the frame handshake (`html.hive-chrome`). React cannot patch an attribute on
 * the document element, so without `suppressHydrationWarning` on it the
 * attribute mismatch makes React re-render the whole document: React #418 in
 * production, on the first admin load inside Hive. The layout's own
 * `suppressHydrationWarning` is checked in root-html-wiring.test.ts.
 */
describe("root html element", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("hydrates past a class an outside script added, without a mismatch report", async () => {
    const markup = renderToString(<section suppressHydrationWarning className="font-a font-b" />);
    const container = document.createElement("div");
    container.innerHTML = markup;
    document.body.appendChild(container);
    // What hive-chrome.js does to the document element before React arrives.
    container.firstElementChild?.classList.add("hive-chrome");

    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await act(async () => {
        hydrateRoot(container, <section suppressHydrationWarning className="font-a font-b" />);
      });
      const mismatches = spy.mock.calls.filter((args) =>
        String(args[0]).includes("didn't match the client"),
      );
      expect(mismatches).toEqual([]);
      expect(container.firstElementChild?.classList.contains("hive-chrome")).toBe(true);
    } finally {
      container.remove();
    }
  });

  it("reports the mismatch when the element does not suppress it (control)", async () => {
    const markup = renderToString(<section className="font-a font-b" />);
    const container = document.createElement("div");
    container.innerHTML = markup;
    document.body.appendChild(container);
    container.firstElementChild?.classList.add("hive-chrome");

    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await act(async () => {
        hydrateRoot(container, <section className="font-a font-b" />);
      });
      const mismatches = spy.mock.calls.filter((args) =>
        String(args[0]).includes("didn't match the client"),
      );
      expect(mismatches.length).toBeGreaterThan(0);
    } finally {
      container.remove();
    }
  });
});
