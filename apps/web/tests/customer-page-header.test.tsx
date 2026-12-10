import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Contact, Ulid } from "@galaxy-farm/core";

/**
 * The customer page header and herd order (B6, B19): the name is the title,
 * Call and Text are one tap when there is a number, Build invoice is in the
 * header, the stat block shows only numbers above zero, cattle that went home
 * sit behind a fold, and Mark settled can be taken back with Undo.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const CUSTOMER = "01ARZ3NDEKTSV4RRFFQ69G5FC1" as Ulid;
const GONE_COW = "01ARZ3NDEKTSV4RRFFQ69G5FG1" as Ulid;
const REVIEW = "01ARZ3NDEKTSV4RRFFQ69G5FR1" as Ulid;

const records = vi.hoisted(() => ({
  contacts: [] as unknown[],
  animals: [] as unknown[],
  reviews: [] as unknown[],
}));
const update = vi.hoisted(() => vi.fn(async () => ({ ok: true, value: {} })));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/admin/customers/x",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({
    records:
      store === "contacts"
        ? records.contacts
        : store === "animals"
          ? records.animals
          : store === "historyReviewItems"
            ? records.reviews
            : [],
    loading: false,
  }),
  useRecord: () => ({ record: undefined, loading: false }),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: vi.fn(),
    update,
    remove: vi.fn(),
    restoreRecord: vi.fn(),
  }),
}));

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

const contact = (phones: unknown[]) =>
  ({
    id: CUSTOMER,
    propertyId: PROPERTY,
    name: "Morgan Lee",
    tags: ["customer"],
    phones,
    emails: [],
  }) as unknown as Contact;

const goneCow = {
  id: GONE_COW,
  propertyId: PROPERTY,
  ownerId: CUSTOMER,
  ownership: "client",
  sex: "female",
  status: "departed",
  tagNumber: "41",
} as unknown as Animal;

function openCustomer() {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <CustomerPage contactId={CUSTOMER} propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  update.mockClear();
  records.contacts = [contact([{ number: "(555) 010-0144" }])];
  records.animals = [];
  records.reviews = [];
  window.history.replaceState(null, "", `/admin/customers/${CUSTOMER}`);
});

describe("the customer page header", () => {
  it("titles the page with the customer's name, with Call, Text, Edit and Build invoice", () => {
    openCustomer();

    expect(screen.getByRole("heading", { level: 1, name: "Morgan Lee" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Call/ }).getAttribute("href")).toBe("tel:5550100144");
    expect(screen.getByRole("link", { name: /Text/ }).getAttribute("href")).toBe("sms:5550100144");
    expect(screen.getByRole("link", { name: "Edit" }).getAttribute("href")).toBe(
      `/admin/contacts?open=${CUSTOMER}`,
    );
    expect(screen.getByRole("link", { name: "Build invoice" }).getAttribute("href")).toBe(
      `/admin/customers/${CUSTOMER}/invoice`,
    );
  });

  it("leaves out Call and Text when there is no number on file", () => {
    records.contacts = [contact([])];
    openCustomer();

    expect(screen.queryByRole("link", { name: /Call/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Text/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Build invoice" })).toBeTruthy();
  });

  it("draws no stat block for a new customer with nothing on file", () => {
    openCustomer();

    expect(screen.queryByText("Head here now")).toBeNull();
    expect(screen.queryByText("Straws stored")).toBeNull();
    expect(screen.queryByText("Picking up")).toBeNull();
  });

  it("folds the cattle that went home behind a Show toggle", () => {
    records.animals = [goneCow];
    openCustomer();

    const fold = screen.getByRole("heading", { level: 2, name: "1 went home" }).closest("details");
    expect(fold).not.toBeNull();
    expect(fold?.open).toBe(false);
    expect(within(fold as HTMLElement).getByText("· Show")).toBeTruthy();
  });
});

describe("Mark settled", () => {
  it("writes the settlement, offers Undo, and Undo puts the review item back as it was", async () => {
    records.reviews = [
      {
        id: REVIEW,
        propertyId: PROPERTY,
        ownerId: CUSTOMER,
        kind: "invoice-line",
        summary: "Hay bales, 4 at $12 not matched",
        details: {},
        importBatch: "batch-test",
      },
    ];
    window.history.replaceState(null, "", `/admin/customers/${CUSTOMER}#review`);
    openCustomer();

    fireEvent.click(screen.getByRole("button", { name: "Mark settled" }));

    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(REVIEW, {
        resolvedAt: expect.any(Date),
        resolution: "Settled on the customer page",
      }),
    );
    await screen.findByText("Marked settled");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));

    await waitFor(() =>
      expect(update).toHaveBeenLastCalledWith(REVIEW, {
        resolvedAt: undefined,
        resolution: undefined,
      }),
    );
  });
});
