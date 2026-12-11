import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { useScrollFade } from "../src/primitives/scroll-fade.js";

/**
 * The fade a scrolling chip or tab row shows on the side that has more to scroll,
 * and the selected chip brought clear of it (audit A10). The hook is shared by the
 * tab strips and the chip rows, so these cases cover each of them. jsdom has no
 * layout, so each case stubs the numbers a browser would report, then scrolls.
 */

function Strip() {
  const fade = useScrollFade<HTMLDivElement>();
  return (
    <div ref={fade.ref} style={fade.style} role="group" aria-label="Chips">
      <span>One</span>
      <span>Two</span>
    </div>
  );
}

/** A strip that is only drawn once `show` is set, as a row behind a loading screen is. */
function LateStrip({ show }: { readonly show: boolean }) {
  const fade = useScrollFade<HTMLDivElement>();
  return show ? (
    <div ref={fade.ref} style={fade.style} role="group" aria-label="Chips">
      <span>One</span>
    </div>
  ) : null;
}

function Chips({ picked }: { readonly picked: string }) {
  const fade = useScrollFade<HTMLDivElement>();
  return (
    <div ref={fade.ref} style={fade.style} role="group" aria-label="Chips">
      <button type="button" aria-pressed={picked === "one"}>
        One
      </button>
      <button type="button" aria-pressed={picked === "last"}>
        Last
      </button>
    </div>
  );
}

/** Gives the strip the measurements a browser would report, and a scrollLeft that clamps. */
function measure(strip: HTMLElement, scrollWidth: number, clientWidth: number, scrollLeft: number) {
  Object.defineProperty(strip, "scrollWidth", { configurable: true, value: scrollWidth });
  Object.defineProperty(strip, "clientWidth", { configurable: true, value: clientWidth });
  let left = scrollLeft;
  Object.defineProperty(strip, "scrollLeft", {
    configurable: true,
    get: () => left,
    set: (value: number) => {
      left = Math.max(0, Math.min(value, scrollWidth - clientWidth));
    },
  });
}

function renderAndScroll(scrollWidth: number, clientWidth: number, scrollLeft: number) {
  render(<Strip />);
  const strip = screen.getByRole("group", { name: "Chips" });
  measure(strip, scrollWidth, clientWidth, scrollLeft);
  fireEvent.scroll(strip);
  return strip;
}

/** A bounding box for a 40-pixel-tall item, from its left and right edges. */
function rect(left: number, right: number): DOMRect {
  return {
    left,
    right,
    top: 0,
    bottom: 40,
    width: right - left,
    height: 40,
    x: left,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect;
}

afterEach(() => {
  delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
  vi.restoreAllMocks();
});

describe("useScrollFade", () => {
  it("has no mask when the row fits", () => {
    const strip = renderAndScroll(300, 300, 0);

    expect(strip.style.maskImage).toBe("");
  });

  it("fades only the right side when the row is cut off at the start", () => {
    const strip = renderAndScroll(600, 300, 0);

    expect(strip.style.maskImage).toContain("calc(100% - 24px)");
    expect(strip.style.maskImage).not.toContain("transparent 0, #000 24px");
  });

  it("fades only the left side when the row is scrolled to its end", () => {
    const strip = renderAndScroll(600, 300, 300);

    expect(strip.style.maskImage).toContain("transparent 0, #000 24px");
    expect(strip.style.maskImage).not.toContain("calc(100% - 24px)");
  });

  it("fades both sides when the row is scrolled into the middle", () => {
    const strip = renderAndScroll(600, 300, 150);

    expect(strip.style.maskImage).toContain("transparent 0, #000 24px");
    expect(strip.style.maskImage).toContain("calc(100% - 24px)");
  });

  it("starts watching a strip that mounts after the first render", () => {
    const { rerender } = render(<LateStrip show={false} />);
    rerender(<LateStrip show />);
    const strip = screen.getByRole("group", { name: "Chips" });
    measure(strip, 600, 300, 0);
    fireEvent.scroll(strip);

    expect(strip.style.maskImage).toContain("calc(100% - 24px)");
  });

  it("brings the chip that is pressed clear of the right edge when it moves there", () => {
    const { rerender } = render(<Chips picked="one" />);
    const strip = screen.getByRole("group", { name: "Chips" });
    const last = screen.getByRole("button", { name: "Last" });
    vi.spyOn(strip, "getBoundingClientRect").mockReturnValue(rect(0, 300));
    vi.spyOn(last, "getBoundingClientRect").mockReturnValue(rect(320, 400));
    measure(strip, 600, 300, 0);

    rerender(<Chips picked="last" />);

    // The chip overhangs the strip's edge less the 24 px the fade covers: 400 less 276.
    expect(strip.scrollLeft).toBe(124);
  });

  it("reveals nothing when one of two pressed chips is un-pressed", () => {
    const { rerender } = render(<Picker multi />);
    const strip = screen.getByRole("group", { name: "Chips" });
    vi.spyOn(strip, "getBoundingClientRect").mockReturnValue(rect(0, 300));
    vi.spyOn(screen.getByRole("button", { name: "Last" }), "getBoundingClientRect").mockReturnValue(
      rect(320, 400),
    );
    measure(strip, 600, 300, 0);
    rerender(<Picker multi />);
    // Mount reveals the pressed "Last" chip. The reader then scrolls back to the start.
    expect(strip.scrollLeft).toBe(124);
    strip.scrollLeft = 0;

    fireEvent.click(screen.getByRole("button", { name: "One" }));

    expect(strip.scrollLeft).toBe(0);
  });

  it("does not jump the strip back to the first chip when the far chip is tapped off", () => {
    const { rerender } = render(<Picker />);
    const strip = screen.getByRole("group", { name: "Chips" });
    vi.spyOn(strip, "getBoundingClientRect").mockReturnValue(rect(0, 300));
    vi.spyOn(screen.getByRole("button", { name: "One" }), "getBoundingClientRect").mockReturnValue(
      rect(0, 100),
    );
    vi.spyOn(screen.getByRole("button", { name: "Last" }), "getBoundingClientRect").mockReturnValue(
      rect(320, 400),
    );
    measure(strip, 600, 300, 0);
    rerender(<Picker />);
    expect(strip.scrollLeft).toBe(124);

    // Tapping the pressed "Last" clears it, so "One" (the "All" chip) is now the choice.
    fireEvent.click(screen.getByRole("button", { name: "Last" }));

    expect(strip.scrollLeft).toBe(124);
  });

  it("keeps the selection in view while the row is still growing, until the strip is touched", () => {
    const { rerender } = render(<Chips picked="last" />);
    const strip = screen.getByRole("group", { name: "Chips" });
    const last = screen.getByRole("button", { name: "Last" });
    vi.spyOn(strip, "getBoundingClientRect").mockReturnValue(rect(0, 300));
    const box = vi.spyOn(last, "getBoundingClientRect").mockReturnValue(rect(320, 400));
    measure(strip, 600, 300, 0);
    rerender(<Chips picked="last" />);
    expect(strip.scrollLeft).toBe(124);

    // Tabs that arrive with the data push the last one further right.
    box.mockReturnValue(rect(376, 456));
    measure(strip, 780, 300, 124);
    rerender(<Chips picked="last" />);
    expect(strip.scrollLeft).toBe(304);

    // Once the person has scrolled it themselves, the strip is theirs.
    fireEvent.pointerDown(strip);
    box.mockReturnValue(rect(500, 580));
    measure(strip, 900, 300, 0);
    rerender(<Chips picked="last" />);
    expect(strip.scrollLeft).toBe(0);
  });

  it("waits for a strip that has a layout before revealing its selection", () => {
    const { rerender } = render(<Chips picked="last" />);
    const strip = screen.getByRole("group", { name: "Chips" });
    vi.spyOn(strip, "getBoundingClientRect").mockReturnValue(rect(0, 0));
    vi.spyOn(screen.getByRole("button", { name: "Last" }), "getBoundingClientRect").mockReturnValue(
      rect(320, 400),
    );
    measure(strip, 600, 300, 0);
    rerender(<Chips picked="last" />);
    // The strip is hidden, so nothing can be scrolled yet.
    expect(strip.scrollLeft).toBe(0);

    vi.spyOn(strip, "getBoundingClientRect").mockReturnValue(rect(0, 300));
    rerender(<Chips picked="last" />);

    expect(strip.scrollLeft).toBe(124);
  });
});

/**
 * Two chips the tests press. Single-select starts on "Last", and tapping the pressed
 * chip again clears it back to "One" (the "All" chip). Multi-select starts with both
 * pressed and toggles each.
 */
function Picker({ multi = false }: { readonly multi?: boolean }) {
  const [picked, setPicked] = useState(multi ? "one,last" : "last");
  const fade = useScrollFade<HTMLDivElement>();
  const keys = picked.split(",");
  const has = (key: string) => keys.includes(key);
  const toggle = (key: string) => {
    if (!multi) return setPicked(has(key) ? "one" : key);
    const next = has(key) ? keys.filter((k) => k !== key) : [...keys, key];
    setPicked(next.join(","));
  };
  return (
    <div ref={fade.ref} style={fade.style} role="group" aria-label="Chips">
      <button type="button" aria-pressed={has("one")} onClick={() => toggle("one")}>
        One
      </button>
      <button type="button" aria-pressed={has("last")} onClick={() => toggle("last")}>
        Last
      </button>
    </div>
  );
}
