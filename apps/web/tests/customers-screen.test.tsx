import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Animal, Contact, Ulid } from "@galaxy-farm/core";
import type { GroupDropOff } from "@galaxy-farm/module-cattle";

/**
 * The Customers list (audit B5) and its quick add (audit B18).
 *
 * The list opens on Here when a customer has cattle on the farm; each row
 * carries a line of counts and Call and Text links built from the stored
 * number; the search has a visible label. "Add a customer" opens a sheet over
 * the list, saves the customer with the Customer role and opens their page.
 *
 * Every person, number and animal here is made up.
 */

const stored = vi.hoisted(() => ({
  current: {} as Record<string, readonly unknown[]>,
  loading: false,
}));
const saved = vi.hoisted(() => ({
  created: [] as { store: string; input: Record<string, unknown> }[],
  pushed: [] as string[],
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({
    records: stored.current[store] ?? [],
    loading: stored.loading,
  }),
  useRecord: (store: string, id: string | undefined) => ({
    record: (stored.current[store] ?? []).find((r) => (r as { id: string }).id === id),
    loading: false,
  }),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: (store: string) => ({
    create: async (input: Record<string, unknown>) => {
      saved.created.push({ store, input });
      return { ok: true, value: { id: "01ARZ3NDEKTSV4RRFFQ69G5F98", ...input } };
    },
    update: async (id: string, patch: Record<string, unknown>) => ({
      ok: true,
      value: { id, ...patch },
    }),
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

// The contacts screen (imported for its zntCustomerIds helper) pulls in the
// sync engine and the owner merge, which reach server-only auth code. Neither
// runs in these tests.
vi.mock("@/app/_components/sync-provider", () => ({
  useSyncEngine: () => ({ syncNow: () => {} }),
}));
vi.mock("@/app/(admin)/admin/requests/_components/customer-actions", () => ({
  mergeOwner: () => undefined,
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/customers",
  useRouter: () => ({
    push: (href: string) => saved.pushed.push(href),
    replace: () => {},
  }),
}));

const { CustomersScreen } =
  await import("../app/(admin)/admin/customers/_components/customers-screen.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const RUTH_ID = "01ARZ3NDEKTSV4RRFFQ69G5C01" as Ulid;
const BOB_ID = "01ARZ3NDEKTSV4RRFFQ69G5C02" as Ulid;
const COW_ID = "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid;
const GROUP_ID = "01ARZ3NDEKTSV4RRFFQ69G5G01" as Ulid;

const base = {
  propertyId: PROPERTY,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
};

/** A customer with a cow in a breeding group on the farm now. */
const RUTH = {
  ...base,
  id: RUTH_ID,
  name: "Ruth Haney",
  firstName: "Ruth",
  lastName: "Haney",
  tags: ["customer"],
  phones: [{ label: "Cell", number: "555-010-0142" }],
  emails: [{ label: "Email", address: "ruth@example.com" }],
} as unknown as Contact;

/** A customer with no phone number on file. */
const BOB = {
  ...base,
  id: BOB_ID,
  name: "Bob Waller",
  firstName: "Bob",
  lastName: "Waller",
  tags: ["customer"],
  phones: [],
  emails: [],
} as unknown as Contact;

const COW = {
  ...base,
  id: COW_ID,
  species: "cattle",
  status: "active",
  ownership: "client",
  ownerId: RUTH_ID,
  name: "Clover",
} as unknown as Animal;

/** Ruth's cow dropped off at the group the day before the test's clock (any past day works). */
const DROP = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5D01",
  groupId: GROUP_ID,
  ownerId: RUTH_ID,
  droppedOffOn: new Date("2026-11-01"),
  animalIds: [COW_ID],
} as unknown as GroupDropOff;

function seed() {
  stored.loading = false;
  stored.current = {
    contacts: [RUTH, BOB],
    animals: [COW],
    groupDropOffs: [DROP],
  };
}

function screenTree() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <CustomersScreen propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>
  );
}

function renderScreen() {
  return render(screenTree());
}

beforeEach(() => {
  window.location.hash = "";
  saved.created.length = 0;
  saved.pushed.length = 0;
  seed();
  // jsdom has no dialog methods; the sheet only needs them to exist.
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

describe("Customers list (B5)", () => {
  it("opens on Here when a customer has cattle on the farm, and says so in the summary", () => {
    renderScreen();

    expect(screen.getByRole("button", { name: /^Here/ })).toHaveAttribute("aria-pressed", "true");
    const list = screen.getByRole("list", { name: "Customers" });
    expect(within(list).getByText("Ruth Haney")).toBeInTheDocument();
    expect(within(list).queryByText("Bob Waller")).not.toBeInTheDocument();
    expect(screen.getByText("2 customers · 1 with cattle here")).toBeInTheDocument();
  });

  it("keeps All when it is tapped before the records load", async () => {
    stored.loading = true;
    const view = renderScreen();
    await userEvent.click(screen.getByRole("button", { name: /^All/ }));

    stored.loading = false;
    view.rerender(screenTree());

    expect(screen.getByRole("button", { name: /^All/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Bob Waller")).toBeInTheDocument();
  });

  it("opens on All when nobody has cattle on the farm", () => {
    stored.current = { contacts: [BOB], animals: [], groupDropOffs: [] };
    renderScreen();

    expect(screen.getByRole("button", { name: /^All/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Bob Waller")).toBeInTheDocument();
  });

  it("a row says its counts in words and carries Call and Text links from the stored number", async () => {
    renderScreen();

    const row = screen.getByRole("list", { name: "Customers" });
    expect(within(row).getByText("1 here")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Call Ruth Haney" })).toHaveAttribute(
      "href",
      "tel:5550100142",
    );
    expect(screen.getByRole("link", { name: "Text Ruth Haney" })).toHaveAttribute(
      "href",
      "sms:5550100142",
    );
  });

  it("leaves out Call and Text for a customer with no number", async () => {
    renderScreen();
    await userEvent.click(screen.getByRole("button", { name: /^All/ }));

    expect(screen.getByRole("link", { name: "Call Ruth Haney" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Call Bob Waller" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Text Bob Waller" })).not.toBeInTheDocument();
  });

  it("labels the search field in words and shows the shorter placeholder", () => {
    renderScreen();

    const search = screen.getByLabelText("Search customers");
    expect(search).toBeVisible();
    expect(search).toHaveAttribute("placeholder", "Name, phone or tag");
  });
});

describe("Add a customer (B18)", () => {
  it("opens a sheet titled Add a customer over the list, and the list does not change", async () => {
    renderScreen();
    await userEvent.click(screen.getByRole("button", { name: /^All/ }));
    await userEvent.click(screen.getByRole("button", { name: "Add a customer" }));

    const sheet = screen.getByRole("dialog", { name: "Add a customer" });
    expect(within(sheet).getByLabelText("First name")).toBeInTheDocument();
    expect(within(sheet).getByLabelText("Last name")).toBeInTheDocument();
    expect(within(sheet).getByPlaceholderText("Number")).toBeInTheDocument();
    expect(within(sheet).getByPlaceholderText("Address")).toBeInTheDocument();
    expect(within(sheet).getByText("More")).toBeInTheDocument();

    const list = screen.getByRole("list", { name: "Customers" });
    expect(within(list).getByText("Ruth Haney")).toBeInTheDocument();
    expect(within(list).getByText("Bob Waller")).toBeInTheDocument();
    expect(saved.pushed).toEqual([]);
  });

  it("ticks Customer by default and keeps the roles under More", async () => {
    renderScreen();
    await userEvent.click(screen.getByRole("button", { name: "Add a customer" }));

    const sheet = screen.getByRole("dialog", { name: "Add a customer" });
    const details = sheet.querySelector("details");
    expect(details).not.toBeNull();
    expect(
      within(details as HTMLElement).getByRole("checkbox", { name: "Customer" }),
    ).toBeChecked();
  });

  it("saves the customer with the Customer role and opens their page", async () => {
    renderScreen();
    await userEvent.click(screen.getByRole("button", { name: "Add a customer" }));
    const sheet = screen.getByRole("dialog", { name: "Add a customer" });

    await userEvent.type(within(sheet).getByLabelText("First name"), "Maren");
    await userEvent.type(within(sheet).getByLabelText("Last name"), "Quill");
    await userEvent.type(within(sheet).getByPlaceholderText("Number"), "555-010-0199");
    await userEvent.type(within(sheet).getByPlaceholderText("Address"), "maren@example.com");
    await act(async () => {
      await userEvent.click(within(sheet).getByRole("button", { name: "Add customer" }));
    });

    expect(saved.created).toHaveLength(1);
    const input = saved.created[0]?.input ?? {};
    expect(saved.created[0]?.store).toBe("contacts");
    expect(input["name"]).toBe("Maren Quill");
    expect(input["tags"]).toEqual(["customer"]);
    expect(input["phones"]).toEqual([{ label: "Cell", number: "555-010-0199" }]);
    expect(input["emails"]).toEqual([{ label: "Email", address: "maren@example.com" }]);
    expect(saved.pushed).toEqual([`/admin/customers/01ARZ3NDEKTSV4RRFFQ69G5F98`]);
  });

  it("a name already on the list is shown first, and Add anyway saves it", async () => {
    renderScreen();
    await userEvent.click(screen.getByRole("button", { name: "Add a customer" }));
    const sheet = screen.getByRole("dialog", { name: "Add a customer" });

    await userEvent.type(within(sheet).getByLabelText("First name"), "Ruth");
    await userEvent.type(within(sheet).getByLabelText("Last name"), "Haney");
    await act(async () => {
      await userEvent.click(within(sheet).getByRole("button", { name: "Add customer" }));
    });

    expect(saved.created).toHaveLength(0);
    expect(within(sheet).getByRole("button", { name: "Add anyway" })).toBeInTheDocument();

    await act(async () => {
      await userEvent.click(within(sheet).getByRole("button", { name: "Add anyway" }));
    });
    expect(saved.created).toHaveLength(1);
    expect(saved.pushed).toEqual([`/admin/customers/01ARZ3NDEKTSV4RRFFQ69G5F98`]);
  });
});
