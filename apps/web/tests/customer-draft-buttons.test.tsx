import { render, screen } from "@testing-library/react";
import { ToastProvider } from "@galaxy-farm/ui";
import { describe, expect, it } from "vitest";

import { CustomerDraftButtons } from "../app/_components/customer-draft";

describe("CustomerDraftButtons", () => {
  const draft = { subject: "Your cattle are ready", body: "Hi Sam,\n\nCome get them." };

  it("shows the subject and the body, not just the buttons", () => {
    render(
      <ToastProvider>
        <CustomerDraftButtons draft={draft} email="sam@example.test" />
      </ToastProvider>,
    );
    expect(screen.getByText("Your cattle are ready")).toBeTruthy();
    expect(screen.getByText(/Come get them\./)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy note" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open in mail" })).toBeTruthy();
  });

  it("offers no mail link without an address", () => {
    render(
      <ToastProvider>
        <CustomerDraftButtons draft={draft} />
      </ToastProvider>,
    );
    expect(screen.queryByRole("link", { name: "Open in mail" })).toBeNull();
  });
});
