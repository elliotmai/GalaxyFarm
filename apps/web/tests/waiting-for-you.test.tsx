import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Actor } from "@galaxy-farm/core";

const data = vi.hoisted(() => ({
  contact: undefined as unknown,
  signed: [] as unknown[],
  signedFails: false,
  billingFails: false,
  invoices: [] as { issued: boolean }[],
  billingIsCustomer: true,
  calves: [] as unknown[],
  showsFail: false,
}));

vi.mock("@/app/(account)/account/forms/_data", () => ({
  customerContact: async () => data.contact,
  signedForms: async () => {
    if (data.signedFails) throw new Error("database offline");
    return data.signed;
  },
}));

vi.mock("@/lib/portal-billing", () => ({
  customerBilling: async () => {
    if (data.billingFails) throw new Error("database offline");
    if (!data.billingIsCustomer) return undefined;
    return { invoices: data.invoices, straws: [], strawsTotal: 0 };
  },
}));

vi.mock("@/lib/glxy-portal-store", () => ({
  ownerShowCalves: async () => {
    if (data.showsFail) throw new Error("database offline");
    return { linked: true, calves: data.calves };
  },
}));

const { WaitingForYou, ShowCalvesLink } =
  await import("../app/(account)/account/_components/waiting-for-you.js");

const ACTOR = { id: "01ACTORAAAAAAAAAAAAAAAAAAA", role: "customer" } as unknown as Actor;
const BOARDING_SIGNED = { formId: "boarding-agreement", formVersion: 1 };

async function renderSection(element: Promise<ReactNode>) {
  return render(<>{await element}</>);
}

function invoice(issued: boolean) {
  return { issued };
}

beforeEach(() => {
  data.contact = { contactId: "01CONTACT" };
  data.signed = [];
  data.signedFails = false;
  data.billingFails = false;
  data.invoices = [];
  data.billingIsCustomer = true;
  data.calves = [];
  data.showsFail = false;
});

describe("Home: waiting for the customer", () => {
  it("lists an unsigned agreement, linked to where it is signed", async () => {
    await renderSection(WaitingForYou({ actor: ACTOR }));

    expect(screen.getByRole("heading", { name: "Waiting for you" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign the boarding agreement" })).toHaveAttribute(
      "href",
      "/account/forms/boarding-agreement",
    );
  });

  it("counts issued invoices only, and says so in the singular", async () => {
    data.signed = [BOARDING_SIGNED];
    data.invoices = [invoice(true), invoice(false)];
    await renderSection(WaitingForYou({ actor: ACTOR }));

    expect(screen.getByRole("link", { name: "1 invoice to look at" })).toHaveAttribute(
      "href",
      "/account/invoices",
    );
    expect(screen.queryByRole("link", { name: /Sign the/ })).toBeNull();
  });

  it("uses the plural for several invoices", async () => {
    data.signed = [BOARDING_SIGNED];
    data.invoices = [invoice(true), invoice(true)];
    await renderSection(WaitingForYou({ actor: ACTOR }));

    expect(screen.getByRole("link", { name: "2 invoices to look at" })).toBeInTheDocument();
  });

  it("draws nothing when nothing is waiting", async () => {
    data.signed = [BOARDING_SIGNED];
    data.invoices = [invoice(false)];
    const { container } = await renderSection(WaitingForYou({ actor: ACTOR }));

    expect(container).toBeEmptyDOMElement();
  });

  it("says so, and keeps the invoice line, when the forms read fails", async () => {
    data.signedFails = true;
    data.invoices = [invoice(true)];
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await renderSection(WaitingForYou({ actor: ACTOR }));

    expect(screen.getByText(/Could not check your paperwork just now/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "1 invoice to look at" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Sign the/ })).toBeNull();
    log.mockRestore();
  });

  it("says so when the billing read fails and still lists the unsigned form", async () => {
    data.billingFails = true;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await renderSection(WaitingForYou({ actor: ACTOR }));

    expect(screen.getByRole("link", { name: "Sign the boarding agreement" })).toBeInTheDocument();
    expect(screen.getByText(/Could not check your paperwork just now/)).toBeInTheDocument();
    log.mockRestore();
  });

  it("shows no forms for an account with no matched contact", async () => {
    data.contact = undefined;
    data.billingIsCustomer = false;
    const { container } = await renderSection(WaitingForYou({ actor: ACTOR }));

    expect(container).toBeEmptyDOMElement();
  });
});

describe("Home: show calves", () => {
  it("links to the show page for a customer with a calf on the program", async () => {
    data.calves = [{ id: "01CALF" }];
    await renderSection(ShowCalvesLink({ actor: ACTOR }));

    expect(screen.getByRole("heading", { name: "Show calves" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Progress, photos and the bill" })).toHaveAttribute(
      "href",
      "/account/shows",
    );
  });

  it("draws nothing for a customer with no calf on the program", async () => {
    const { container } = await renderSection(ShowCalvesLink({ actor: ACTOR }));

    expect(container).toBeEmptyDOMElement();
  });

  it("draws nothing when the program read fails, and logs it", async () => {
    data.showsFail = true;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = await renderSection(ShowCalvesLink({ actor: ACTOR }));

    expect(container).toBeEmptyDOMElement();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
