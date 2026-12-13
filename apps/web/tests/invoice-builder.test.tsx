import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";
import type { GroupInvoice } from "@galaxy-farm/module-cattle";

/**
 * The draft builder for one customer. Typing a quantity, the pinned total and
 * Make draft, and the last bill copied back in. Nothing here touches QuickBooks.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const CUSTOMER = "01ARZ3NDEKTSV4RRFFQ69G5FC1" as Ulid;
const PAST = "01ARZ3NDEKTSV4RRFFQ69G5FB1" as Ulid;

const data = vi.hoisted(() => ({
  drafts: [] as unknown[],
  create: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/customers/customer/invoice",
}));

vi.mock("@/app/(admin)/_components/up-override", () => ({
  setUpOverride: vi.fn(),
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => {
    if (store === "contacts") {
      return {
        records: [{ id: CUSTOMER, name: "Ruth Ansel", emails: [], deletedAt: undefined }],
        loading: false,
      };
    }
    return { records: [], loading: false };
  },
}));

vi.mock("@/lib/invoicing", () => ({
  useInvoicing: () => ({
    loading: false,
    drafts: data.drafts,
    draftApi: { create: data.create },
    buildDraft: vi.fn(),
  }),
}));

const { InvoiceBuilder } =
  await import("../app/(admin)/admin/customers/[id]/_components/invoice-builder.js");

function pastBill(): GroupInvoice {
  return {
    id: PAST,
    propertyId: PROPERTY,
    ownerId: CUSTOMER,
    status: "entered",
    invoiceDate: new Date("2026-11-03T12:00:00"),
    lines: [
      {
        item: "Yardage-Cow",
        description: "North pasture cows",
        quantity: 9,
        unitCents: 800,
      },
      { item: "Eartag", description: "", quantity: 2, unitCents: 350 },
    ],
  } as unknown as GroupInvoice;
}

function view() {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <InvoiceBuilder contactId={CUSTOMER} propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

function quantityOf(item: string) {
  return screen.getByRole("spinbutton", { name: `Quantity of ${item}` });
}

beforeEach(() => {
  data.drafts = [];
  data.create.mockReset();
  data.create.mockResolvedValue({ ok: false, error: "not used" });
});

describe("Build invoice: the quantity", () => {
  it("takes a typed number, so 13 head is two keystrokes", async () => {
    const user = userEvent.setup();
    view();

    await user.type(quantityOf("Yardage-Cow"), "13");

    expect(quantityOf("Yardage-Cow")).toHaveValue(13);
    const total = screen.getByRole("region", { name: /Total/ });
    expect(within(total).getByText("$104.00")).toBeVisible();
  });

  it("counts an empty field as 0, so the total drops the line", async () => {
    const user = userEvent.setup();
    view();

    await user.type(quantityOf("Yardage-Cow"), "4");
    await user.clear(quantityOf("Yardage-Cow"));

    expect(quantityOf("Yardage-Cow")).toHaveValue(null);
    expect(screen.getByRole("button", { name: "Fewer Yardage-Cow" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    const total = screen.getByRole("region", { name: /Total/ });
    expect(within(total).getByText("$0.00")).toBeVisible();
  });

  it("will not go below 0 when a negative number is typed", () => {
    view();

    fireEvent.change(quantityOf("Eartag"), { target: { value: "-4" } });

    expect(quantityOf("Eartag")).toHaveValue(null);
    expect(screen.getByRole("button", { name: "Fewer Eartag" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("still steps with the minus and plus buttons", async () => {
    const user = userEvent.setup();
    view();

    await user.click(screen.getByRole("button", { name: "More Eartag" }));
    await user.click(screen.getByRole("button", { name: "More Eartag" }));

    expect(quantityOf("Eartag")).toHaveValue(2);
  });
});

describe("Build invoice: the pinned total", () => {
  it("keeps the total and Make draft in one bar", () => {
    view();

    const bar = screen.getByRole("region", { name: /Total/ });
    expect(within(bar).getByRole("button", { name: "Make draft" })).toBeVisible();
    expect(bar.className).toContain("sticky");
  });

  it("makes a draft from the typed quantities", async () => {
    const user = userEvent.setup();
    view();

    await user.type(quantityOf("Yardage-Cow"), "13");
    const bar = screen.getByRole("region", { name: /Total/ });
    await user.click(within(bar).getByRole("button", { name: "Make draft" }));

    expect(data.create).toHaveBeenCalledTimes(1);
    const sent = data.create.mock.calls[0]?.[0] as { lines: { item: string; quantity: number }[] };
    expect(sent.lines).toEqual([
      expect.objectContaining({ item: "Yardage-Cow", quantity: 13, unitCents: 800 }),
    ]);
    // The mock fails the save, so the message shows that the failed path settled too.
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not make the draft");
  });
});

describe("Build invoice: the last bill", () => {
  it("shows the lines billed last time before the charges", () => {
    data.drafts = [pastBill()];
    view();

    const last = screen.getByRole("heading", { name: /Last billed/ });
    expect(last).toBeVisible();
    expect(screen.getByText("North pasture cows")).toBeVisible();
    expect(screen.getByText("9 × $8.00 = $72.00")).toBeVisible();
    const charges = screen.getByRole("heading", { name: "Services and charges" });
    expect(last.compareDocumentPosition(charges) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("fills the quantities from the last bill with one tap", async () => {
    const user = userEvent.setup();
    data.drafts = [pastBill()];
    view();

    await user.click(screen.getByRole("button", { name: "Use these quantities" }));

    expect(quantityOf("Yardage-Cow")).toHaveValue(9);
    expect(quantityOf("Eartag")).toHaveValue(2);
  });

  it("puts back what was typed when the copy is undone", async () => {
    const user = userEvent.setup();
    data.drafts = [pastBill()];
    view();

    await user.type(quantityOf("Wormer"), "5");
    await user.click(screen.getByRole("button", { name: "Use these quantities" }));
    expect(quantityOf("Wormer")).toHaveValue(null);
    await user.click(await screen.findByRole("button", { name: "Undo" }));

    expect(quantityOf("Wormer")).toHaveValue(5);
    expect(quantityOf("Yardage-Cow")).toHaveValue(null);
  });

  it("shows no last bill when the customer has none", () => {
    view();

    expect(screen.queryByRole("heading", { name: /Last billed/ })).toBeNull();
  });
});
