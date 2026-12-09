import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";

/**
 * A catalog that is not connected on this server. The search answers 200 with
 * `available: false`, and the screen says so in plain words rather than failing
 * the request, which the browser would log as a console error on every search.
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

beforeEach(() => {
  window.history.replaceState(null, "", "/admin/cattle/catalog#q=Montego");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("catalog with no registry connected", () => {
  it("says the lookup is not set up here, and logs nothing to the console", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => ({
        ok: true,
        json: async () =>
          url.includes("/api/registry/search")
            ? { available: false, found: [], total: 0 }
            : { breeds: [] },
      })) as unknown as typeof fetch,
    );

    render(
      <ToastProvider>
        <ConfirmProvider>
          <CatalogScreen propertyId={PROPERTY} actorId={ACTOR} />
        </ConfirmProvider>
      </ToastProvider>,
    );

    expect(await screen.findByText("Registry lookup isn't set up here.")).toBeInTheDocument();
    expect(errors).not.toHaveBeenCalled();
    expect(screen.queryByText("The catalog could not be reached")).toBeNull();
  });
});
