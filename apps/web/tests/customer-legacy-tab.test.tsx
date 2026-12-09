import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Contact, Ulid } from "@galaxy-farm/core";

/**
 * An old `/admin/customers/<id>?tab=invoices` link opens Invoices (decision 79).
 * The legacy name is read once on arrival and copied into the hash; a hash that
 * already names a section wins, and the query string is taken off the address.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const CUSTOMER = "01ARZ3NDEKTSV4RRFFQ69G5FC1" as Ulid;

const replace = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/admin/customers/x",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({
    records:
      store === "contacts"
        ? [
            {
              id: CUSTOMER,
              propertyId: PROPERTY,
              name: "Dana Customer",
              tags: ["customer"],
              phones: [],
              emails: [],
            } as unknown as Contact,
          ]
        : [],
    loading: false,
  }),
  useRecord: () => ({ record: undefined, loading: false }),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async () => ({ ok: true, value: {} }),
    update: async () => ({ ok: true, value: {} }),
    remove: async () => ({ ok: true, value: {} }),
  }),
}));

// Sub-components that reach the server (auth, drafts, forms) are not under test.
vi.mock("@/app/_components/customer-draft", () => ({
  CustomerDraftButtons: () => null,
}));
vi.mock("@/app/(admin)/admin/contacts/_components/owner-herd", () => ({
  OwnerHerd: () => null,
}));
vi.mock("../app/(admin)/admin/customers/[id]/_components/customer-forms", () => ({
  CustomerForms: () => null,
}));
vi.mock("../app/(admin)/admin/customers/[id]/_components/calves-here", () => ({
  CalvesHere: () => null,
}));

const { ToastProvider, ConfirmProvider } = await import("@galaxy-farm/ui");
const { CustomerPage } =
  await import("../app/(admin)/admin/customers/[id]/_components/customer-page.js");

function go(path: string) {
  window.history.replaceState(null, "", path);
}

function openCustomer() {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <CustomerPage contactId={CUSTOMER} propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

function selectedTab(): string {
  return (
    screen.getAllByRole("tab").find((tab) => tab.getAttribute("aria-selected") === "true")
      ?.textContent ?? ""
  );
}

beforeEach(() => {
  replace.mockClear();
  go("/");
});

describe("the customer page's legacy ?tab= link", () => {
  it("opens Invoices for ?tab=invoices, and moves the choice into the hash", async () => {
    go(`/admin/customers/${CUSTOMER}?tab=invoices`);
    openCustomer();

    await waitFor(() => expect(selectedTab()).toMatch(/^Invoices/));
    expect(window.location.hash).toBe("#invoices");
    expect(window.location.search).toBe("");
    expect(replace).toHaveBeenCalledWith(`/admin/customers/${CUSTOMER}#invoices`, {
      scroll: false,
    });
  });

  it("lets a section already in the hash win over the legacy name", async () => {
    go(`/admin/customers/${CUSTOMER}?tab=invoices#breeding`);
    openCustomer();

    await waitFor(() => expect(selectedTab()).toMatch(/^Breeding/));
    expect(window.location.hash).toBe("#breeding");
  });
});
