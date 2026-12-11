import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * On a page drawn from the server, offline says when its copy loaded (audit J2).
 */

const state = vi.hoisted(() => ({
  pathname: "/admin/business",
  offline: false,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
}));

vi.mock("@/app/_components/sync-provider", () => ({
  useSyncStatus: () => ({ offline: state.offline }),
}));

const { NoSignalNote } = await import("../app/(admin)/_components/no-signal-note.js");

const LOADED = new Date(2026, 9, 29, 9, 40).getTime();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 29, 9, 45));
  state.pathname = "/admin/business";
  state.offline = false;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the no-signal note", () => {
  it("shows nothing online", () => {
    render(<NoSignalNote renderedAt={LOADED} />);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows nothing on a page drawn from the device", () => {
    state.pathname = "/admin/animals";
    state.offline = true;
    render(<NoSignalNote renderedAt={LOADED} />);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("says when the copy loaded, on a page drawn from the server", () => {
    state.offline = true;
    render(<NoSignalNote renderedAt={LOADED} />);
    expect(screen.getByRole("status").textContent).toBe(
      "No signal. Showing what loaded at 9:40 AM.",
    );
  });

  it("restamps the time when the page changes while online", () => {
    const { rerender } = render(<NoSignalNote renderedAt={LOADED} />);
    vi.setSystemTime(new Date(2026, 9, 29, 11, 0));
    state.pathname = "/admin/requests";
    rerender(<NoSignalNote renderedAt={LOADED} />);

    state.offline = true;
    rerender(<NoSignalNote renderedAt={LOADED} />);
    expect(screen.getByRole("status").textContent).toBe(
      "No signal. Showing what loaded at 11:00 AM.",
    );
  });
});
