import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";

import { Tabs, type TabDefinition } from "../src/primitives/tabs.js";

/**
 * A tab row that holds more tabs than a phone has room for (audit A10).
 *
 * The customer page has nine tabs; at 390 px three and a half show and nothing
 * says the row scrolls. The strip now fades the side that is cut off, brings the
 * selected tab into view, and on a phone keeps four tabs and moves the rest into
 * a "More" menu. jsdom has no layout and no matchMedia, so each test supplies the
 * one measurement or media query it depends on.
 */

const customerTabs: readonly TabDefinition[] = [
  { id: "cattle", label: "Cattle" },
  { id: "breeding", label: "Breeding" },
  { id: "invoices", label: "Invoices" },
  { id: "semen", label: "Semen" },
  { id: "visits", label: "Visits" },
  { id: "health", label: "Health" },
  { id: "check", label: "To check" },
  { id: "forms", label: "Forms" },
  { id: "notes", label: "Notes" },
];

function renderTabs(tabs: readonly TabDefinition[] = customerTabs, defaultTab?: string) {
  return render(
    <Tabs tabs={tabs} label="Customer sections" defaultTab={defaultTab}>
      {(active) => <p>Showing {active}</p>}
    </Tabs>,
  );
}

/** Makes `window.matchMedia` answer for the phone query only, as a phone would. */
function stubPhone(isPhone: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: isPhone && query === "(max-width: 47.99rem)",
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

/** Gives the strip the measurements a real browser would report, and a scrollLeft that clamps. */
function measureStrip(
  strip: HTMLElement,
  scrollWidth: number,
  clientWidth: number,
  scrollLeft: number,
) {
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

function tabNames(): string[] {
  return screen.getAllByRole("tab").map((tab) => tab.textContent ?? "");
}

afterEach(() => {
  // Removes the stub, so a later suite in this file sees no matchMedia at all.
  delete (window as Partial<Window>).matchMedia;
  delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
  vi.restoreAllMocks();
});

describe("a tab row that is not a phone's crowded row", () => {
  it("draws all nine tabs and no More button when matchMedia is missing", () => {
    renderTabs();

    expect(screen.getAllByRole("tab")).toHaveLength(9);
    expect(screen.queryByRole("button", { name: "More" })).not.toBeInTheDocument();
  });

  it("draws all nine tabs on a wide screen", () => {
    stubPhone(false);
    renderTabs();

    expect(screen.getAllByRole("tab")).toHaveLength(9);
    expect(screen.queryByRole("button", { name: "More" })).not.toBeInTheDocument();
  });

  it("keeps a phone's strip whole at five tabs or fewer", () => {
    stubPhone(true);
    renderTabs(customerTabs.slice(0, 5));

    expect(screen.getAllByRole("tab")).toHaveLength(5);
    expect(screen.queryByRole("button", { name: "More" })).not.toBeInTheDocument();
  });
});

describe("a phone with more than five tabs", () => {
  it("shows the first four as tabs and a More button for the rest", () => {
    stubPhone(true);
    renderTabs();

    expect(tabNames()).toEqual(["Cattle", "Breeding", "Invoices", "Semen"]);
    const more = screen.getByRole("button", { name: "More" });
    expect(more).toHaveAttribute("aria-haspopup", "menu");
    expect(more).toHaveAttribute("aria-expanded", "false");
  });

  it("opens a menu of the rest, with the More button saying it is open", () => {
    stubPhone(true);
    renderTabs();

    const more = screen.getByRole("button", { name: "More" });
    fireEvent.click(more);

    const menu = screen.getByRole("menu");
    expect(more).toHaveAttribute("aria-expanded", "true");
    expect(
      within(menu)
        .getAllByRole("menuitemradio")
        .map((item) => item.textContent),
    ).toEqual(["Visits", "Health", "To check", "Forms", "Notes"]);
  });

  it("gives the fourth place to a selected tab that was in the menu", () => {
    stubPhone(true);
    renderTabs(customerTabs, "notes");

    expect(tabNames()).toEqual(["Cattle", "Breeding", "Invoices", "Notes"]);
    expect(screen.getByRole("tab", { name: "Notes" })).toHaveAttribute("aria-selected", "true");
  });

  it("selects a tab picked from the menu exactly as a tap would, and closes the menu", () => {
    stubPhone(true);
    renderTabs();

    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Health" }));

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByText("Showing health")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Health" })).toHaveAttribute("aria-selected", "true");
    // The same URL write a tap makes: the hash names the tab.
    expect(window.location.hash).toBe("#health");
  });

  it("closes on Escape and hands focus back to More", () => {
    stubPhone(true);
    renderTabs();

    const more = screen.getByRole("button", { name: "More" });
    fireEvent.click(more);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(more).toHaveFocus();
  });

  it("closes on a tap outside the menu", () => {
    stubPhone(true);
    renderTabs();

    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.pointerDown(document.body);

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("closes when focus leaves it, and stays shut after a widen", () => {
    const listeners: Array<() => void> = [];
    let phone = true;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      get matches() {
        return phone && query === "(max-width: 47.99rem)";
      },
      media: query,
      addEventListener: (_type: string, listener: () => void) => listeners.push(listener),
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    renderTabs();
    const more = screen.getByRole("button", { name: "More" });

    fireEvent.click(more);
    const visits = screen.getByRole("menuitemradio", { name: "Visits" });
    fireEvent.focusOut(visits, { relatedTarget: more });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    fireEvent.click(more);
    phone = false;
    act(() => listeners.forEach((listener) => listener()));
    expect(screen.queryByRole("button", { name: "More" })).not.toBeInTheDocument();
    phone = true;
    act(() => listeners.forEach((listener) => listener()));
    expect(screen.getByRole("button", { name: "More" })).toHaveAttribute("aria-expanded", "false");
  });

  it("keeps the arrow keys on the tabs that are on the strip", () => {
    stubPhone(true);
    renderTabs();

    fireEvent.click(screen.getByRole("tab", { name: "Semen" }));
    fireEvent.keyDown(screen.getByRole("tablist"), { key: "ArrowRight" });

    // Semen is the last tab on the strip, so the arrow wraps to Cattle and not
    // to Visits, which has no button to focus.
    expect(screen.getByRole("tab", { name: "Cattle" })).toHaveAttribute("aria-selected", "true");
  });
});

describe("the fade on an overflowing strip", () => {
  it("has no mask when everything fits", () => {
    renderTabs(customerTabs.slice(0, 3));
    const strip = screen.getByRole("tablist");
    measureStrip(strip, 300, 300, 0);
    fireEvent.scroll(strip);

    expect(strip.style.maskImage).toBe("");
  });

  it("fades only the right side when the row is cut off at the end", () => {
    renderTabs();
    const strip = screen.getByRole("tablist");
    measureStrip(strip, 600, 300, 0);
    fireEvent.scroll(strip);

    expect(strip.style.maskImage).toContain("calc(100% - 24px)");
    expect(strip.style.maskImage).not.toContain("transparent 0, #000 24px");
  });

  it("fades both sides when the row is scrolled into the middle", () => {
    renderTabs();
    const strip = screen.getByRole("tablist");
    measureStrip(strip, 600, 300, 150);
    fireEvent.scroll(strip);

    expect(strip.style.maskImage).toContain("transparent 0, #000 24px");
    expect(strip.style.maskImage).toContain("calc(100% - 24px)");
  });

  it("measures again when a tab's count grows, without the strip resizing", () => {
    const observed: Element[] = [];
    let notify: (() => void) | undefined;
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      constructor(callback: () => void) {
        notify = callback;
      }
      observe(element: Element) {
        observed.push(element);
      }
      disconnect() {}
    };
    renderTabs(customerTabs.slice(0, 3));
    const strip = screen.getByRole("tablist");
    expect(observed).toContain(screen.getByRole("tab", { name: "Invoices" }));
    expect(strip.style.maskImage).toBe("");

    measureStrip(strip, 600, 300, 0);
    act(() => notify?.());

    expect(strip.style.maskImage).toContain("calc(100% - 24px)");
  });

  it("takes the fade off again once the row is scrolled to its end", () => {
    renderTabs();
    const strip = screen.getByRole("tablist");
    measureStrip(strip, 600, 300, 0);
    fireEvent.scroll(strip);
    expect(strip.style.maskImage).not.toBe("");

    strip.scrollLeft = 300;
    fireEvent.scroll(strip);

    expect(strip.style.maskImage).toContain("transparent 0, #000 24px");
    expect(strip.style.maskImage).not.toContain("calc(100% - 24px)");
  });
});

describe("the selected tab on the strip", () => {
  it("is scrolled clear of the right edge when the selection moves there", () => {
    renderTabs();
    const strip = screen.getByRole("tablist");
    const notes = screen.getByRole("tab", { name: "Notes" });
    // The strip spans 0 to 300 px; the Notes tab sits at 320 to 400 px, past it.
    vi.spyOn(strip, "getBoundingClientRect").mockReturnValue(rect(0, 300));
    vi.spyOn(notes, "getBoundingClientRect").mockReturnValue(rect(320, 400));
    measureStrip(strip, 600, 300, 0);

    fireEvent.click(notes);

    // Right edge at 300, less the 24 px kept clear of the fade: 276, so the strip
    // moves by the 124 px the tab overhangs that line.
    expect(strip.scrollLeft).toBe(124);
  });

  it("scrolls a tab reached from the keyboard clear of the fade", () => {
    renderTabs();
    const strip = screen.getByRole("tablist");
    const notes = screen.getByRole("tab", { name: "Notes" });
    vi.spyOn(strip, "getBoundingClientRect").mockReturnValue(rect(0, 300));
    vi.spyOn(notes, "getBoundingClientRect").mockReturnValue(rect(320, 400));
    measureStrip(strip, 600, 300, 0);

    act(() => notes.focus());

    expect(strip.scrollLeft).toBe(124);
  });

  it("scrolls only the strip, never the page", () => {
    renderTabs();
    const strip = screen.getByRole("tablist");
    const notes = screen.getByRole("tab", { name: "Notes" });
    vi.spyOn(strip, "getBoundingClientRect").mockReturnValue(rect(0, 300));
    vi.spyOn(notes, "getBoundingClientRect").mockReturnValue(rect(320, 400));
    measureStrip(strip, 600, 300, 0);
    const scrollTo = vi.spyOn(window, "scrollTo");

    fireEvent.click(notes);

    expect(scrollTo).not.toHaveBeenCalled();
  });
});

/** A bounding box for a 40-pixel-tall tab, from its left and right edges. */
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
