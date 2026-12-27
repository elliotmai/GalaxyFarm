import { render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The refresh on open only runs when the server answers (audit J1): one that
 * cannot reach it becomes a full page load, and offline that load never ends.
 */

const refresh = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

const { RefreshOnOpen } = await import("../app/_components/refresh-on-open.js");

const online = (value: boolean) => vi.spyOn(navigator, "onLine", "get").mockReturnValue(value);

beforeEach(() => {
  refresh.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the refresh on open", () => {
  it("refreshes once the server answers, even with a refusal", async () => {
    online(true);
    const fetchMock = vi.fn(async () => new Response(null, { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<RefreshOnOpen />);

    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/ping",
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  it("does not refresh when the server cannot be reached", async () => {
    online(true);
    const fetchMock = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<RefreshOnOpen />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await Promise.resolve();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("does not even ask when the device says it is offline", async () => {
    online(false);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(<RefreshOnOpen />);
    await Promise.resolve();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("refreshes when the signal comes back", async () => {
    const line = online(false);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 204 })),
    );
    render(<RefreshOnOpen />);
    await Promise.resolve();
    expect(refresh).not.toHaveBeenCalled();

    line.mockReturnValue(true);
    window.dispatchEvent(new Event("online"));

    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  });
});

describe("an open screen", () => {
  it("re-asks the server every few minutes without being resumed", async () => {
    online(true);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 200 })),
    );
    const { OPEN_REFRESH_EVERY_MS } = await import("../app/_components/refresh-on-open.js");

    render(<RefreshOnOpen />);
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(OPEN_REFRESH_EVERY_MS + 100);
    await waitFor(() => expect(refresh.mock.calls.length).toBeGreaterThanOrEqual(2));
    vi.useRealTimers();
  });
});
