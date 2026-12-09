import { renderToString } from "react-dom/server";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ROUTE_PENDING_GIVE_UP_MS,
  RoutePendingBar,
  isRouteChangingLink,
} from "../app/(admin)/_components/route-pending-bar.js";

/**
 * The route pointer the mocked navigation hooks read. Hoisted so the mock
 * factory can see it.
 */
const route = vi.hoisted(() => ({ pathname: "/admin/animals", search: "" }));

vi.mock("next/navigation", () => ({
  usePathname: () => route.pathname,
  useSearchParams: () => new URLSearchParams(route.search),
}));

/** A link that does not navigate jsdom, so the click is only the event. */
function Link({
  href,
  children,
  ...rest
}: { href: string; children: string } & React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a href={href} onClick={(event) => event.preventDefault()} {...rest}>
      {children}
    </a>
  );
}

function Harness() {
  return (
    <>
      <Link href="/admin/herd">Herd</Link>
      <Link href="/admin/animals?tab=health">Health tab</Link>
      <Link href="/admin/animals" id="here">
        Here
      </Link>
      <Link href="#notes">Notes</Link>
      <Link href="https://elsewhere.example/page">Elsewhere</Link>
      <Link href="/admin/feed" target="_blank" rel="noreferrer">
        New tab
      </Link>
      <Link href="/admin/feed/export.csv" download="export.csv">
        Download
      </Link>
      <RoutePendingBar />
    </>
  );
}

function bar() {
  return screen.queryByRole("progressbar", { name: "Loading page" });
}

function click(text: string, init: MouseEventInit = {}) {
  fireEvent.click(screen.getByRole("link", { name: text }), { button: 0, ...init });
}

describe("RoutePendingBar", () => {
  beforeEach(() => {
    route.pathname = "/admin/animals";
    route.search = "";
    // The bar compares against the browser's own location, so put jsdom on
    // the page the mocked router says it is on.
    window.history.replaceState(null, "", "/admin/animals");
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("is not in the server-rendered markup", () => {
    expect(renderToString(<RoutePendingBar />)).toBe("");
  });

  it("is hidden until a route-changing link is clicked", () => {
    render(<Harness />);
    expect(bar()).toBeNull();
  });

  it("shows from an internal link click until the route changes", () => {
    const { rerender } = render(<Harness />);
    click("Herd");
    expect(bar()).not.toBeNull();

    route.pathname = "/admin/herd";
    rerender(<Harness />);
    expect(bar()).toBeNull();
  });

  it("clears when only the query changes", () => {
    const { rerender } = render(<Harness />);
    click("Health tab");
    expect(bar()).not.toBeNull();

    route.search = "tab=health";
    rerender(<Harness />);
    expect(bar()).toBeNull();
  });

  it("does not start for links that do not change the route", () => {
    render(<Harness />);
    click("Here");
    click("Notes");
    click("Elsewhere");
    click("New tab");
    click("Download");
    expect(bar()).toBeNull();
  });

  it("does not start for modified or non-primary clicks", () => {
    render(<Harness />);
    click("Herd", { metaKey: true });
    click("Herd", { ctrlKey: true });
    click("Herd", { shiftKey: true });
    click("Herd", { button: 1 });
    expect(bar()).toBeNull();
  });

  it("gives up if the navigation never happens", () => {
    render(<Harness />);
    click("Herd");
    expect(bar()).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(ROUTE_PENDING_GIVE_UP_MS);
    });
    expect(bar()).toBeNull();
  });
});

describe("isRouteChangingLink", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/admin/animals?tab=herd");
  });

  function anchor(href: string, attrs: Record<string, string> = {}): HTMLAnchorElement {
    const a = document.createElement("a");
    a.setAttribute("href", href);
    for (const [key, value] of Object.entries(attrs)) a.setAttribute(key, value);
    return a;
  }

  it("treats another path or query on the same origin as a route change", () => {
    expect(isRouteChangingLink(anchor("/admin/herd"), window.location)).toBe(true);
    expect(isRouteChangingLink(anchor("/admin/animals?tab=health"), window.location)).toBe(true);
  });

  it("ignores the current page, hashes, other origins and new tabs", () => {
    expect(isRouteChangingLink(anchor("/admin/animals?tab=herd"), window.location)).toBe(false);
    expect(isRouteChangingLink(anchor("#top"), window.location)).toBe(false);
    expect(isRouteChangingLink(anchor("https://elsewhere.example/"), window.location)).toBe(false);
    expect(isRouteChangingLink(anchor("/admin/herd", { target: "_blank" }), window.location)).toBe(
      false,
    );
    expect(isRouteChangingLink(anchor("/admin/herd", { download: "" }), window.location)).toBe(
      false,
    );
  });
});
