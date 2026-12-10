import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";

/**
 * The catalog's filters live in the URL hash (decision 79), like every other
 * screen's: a refresh, a shared link and Back land on the same search.
 */

vi.mock("@/lib/local/use-records", () => ({
  useRecords: () => ({ records: [], loading: false }),
  useRecord: () => ({ record: undefined, loading: false }),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async () => ({ ok: true, value: {} }),
    update: async () => ({ ok: true, value: {} }),
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/cattle/catalog",
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}));

const { CatalogScreen } =
  await import("../app/(admin)/admin/cattle/catalog/_components/catalog-screen.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;

function fetchMock() {
  return vi.fn(async (url: string) => ({
    ok: true,
    json: async () =>
      url.includes("/api/registry/search") ? { found: [], total: 0 } : { breeds: [] },
  })) as unknown as typeof fetch;
}

const searches = (fetcher: typeof fetch): string[] =>
  vi
    .mocked(fetcher)
    .mock.calls.map((call) => String(call[0]))
    .filter((url) => url.includes("/api/registry/search"));

function view() {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <CatalogScreen propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  window.history.replaceState(null, "", "/admin/cattle/catalog");
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("catalog filters in the URL hash", () => {
  it("reads the horns, sex, clean-tests, birth years and words from the hash on arrival", async () => {
    window.history.replaceState(
      null,
      "",
      "/admin/cattle/catalog#q=Montego&sex=male&horns=polled&clean=on&from=2019&to=2021",
    );
    const fetcher = fetchMock();
    vi.stubGlobal("fetch", fetcher);
    view();

    await vi.waitFor(() => expect(searches(fetcher).length).toBeGreaterThan(0));
    const last = new URL(searches(fetcher).at(-1)!, "http://x");
    expect(last.searchParams.get("text")).toBe("Montego");
    expect(last.searchParams.get("sex")).toBe("male");
    expect(last.searchParams.get("horns")).toBe("polled");
    expect(last.searchParams.get("clean")).toBe("1");
    expect(last.searchParams.get("bornFrom")).toBe("2019");
    expect(last.searchParams.get("bornTo")).toBe("2021");
  });

  it("writes the horns choice into the hash, and clearing it takes the part away", async () => {
    vi.stubGlobal("fetch", fetchMock());
    const user = userEvent.setup();
    view();

    await user.click(screen.getByRole("button", { name: /More filters/ }));
    const horns = screen.getByRole("group", { name: "Horns" });
    await user.click(within(horns).getByRole("button", { name: "Polled" }));
    expect(window.location.hash).toContain("horns=polled");

    await user.click(within(horns).getByRole("button", { name: "Polled" }));
    expect(window.location.hash).not.toContain("horns=");
  });

  it("writes the sex chip into the hash", async () => {
    vi.stubGlobal("fetch", fetchMock());
    const user = userEvent.setup();
    view();

    await user.click(screen.getByRole("button", { name: "Bulls" }));
    expect(window.location.hash).toContain("sex=male");
  });
});
