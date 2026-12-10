import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Actor } from "@galaxy-farm/core";

const auth = vi.hoisted(() => ({ actor: undefined as unknown }));

vi.mock("@/lib/auth", () => ({
  currentActor: async () => auth.actor,
}));

const { default: PaperworkPage } = await import("../app/(account)/account/paperwork/page.js");

describe("customer Paperwork page", () => {
  it("reaches forms, invoices and stored straws in one tap each", async () => {
    auth.actor = { id: "01ACTORAAAAAAAAAAAAAAAAAAA", role: "customer" } as unknown as Actor;
    render(await PaperworkPage());

    const list = within(screen.getByRole("list"));
    expect(list.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/account/forms",
      "/account/invoices",
      "/account/invoices#straws-heading",
    ]);
    expect(screen.getByRole("link", { name: /Forms/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Invoices/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Stored straws/ })).toBeInTheDocument();
  });
});
