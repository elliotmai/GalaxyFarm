import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";
import type { OfficialTagOwed } from "@galaxy-farm/module-cattle";

import { NeedsYou } from "../app/(admin)/admin/_components/needs-you.js";
import { officialTagNeed } from "../app/(admin)/admin/_components/official-tag-need.js";

/**
 * The official eartag row on Today (CATTLE-R8): one row however many cattle
 * are owed a tag, a straight link when it is one animal, a list when several.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5A${String(n).padStart(2, "0")}` as Ulid;
const label = (animal: Pick<Animal, "name">) => animal.name ?? "Unnamed";

const owed = (n: number, name: string, reason: OfficialTagOwed["reason"]): OfficialTagOwed => ({
  animal: { id: id(n), name, species: "cattle" } as Animal,
  reason,
});

describe("the official eartag row on Today", () => {
  it("is not there when nobody is owed one", () => {
    expect(officialTagNeed([], label as never)).toBeUndefined();
  });

  it("names the one animal and goes straight to her papers", () => {
    const need = officialTagNeed([owed(1, "Juniper", "intact")], label as never);
    if (need === undefined) throw new Error("no need");
    render(<NeedsYou needs={[need]} />);

    expect(screen.getByText("Juniper has no official eartag on file")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Add it" });
    expect(link.getAttribute("href")).toBe(`/admin/cattle/${id(1)}#papers`);
  });

  it("counts several in one row and lists them, each a link to hers, with why", async () => {
    const user = userEvent.setup();
    const need = officialTagNeed(
      [owed(1, "Juniper", "intact"), owed(2, "Comet", "shown"), owed(3, "Willow", "intact")],
      label as never,
    );
    if (need === undefined) throw new Error("no need");
    render(<NeedsYou needs={[need]} />);

    expect(screen.getByText("3 cattle have no official eartag on file")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Comet/ })).toBeNull();

    await user.click(screen.getByRole("button", { name: "See who" }));
    const comet = screen.getByRole("link", { name: /Comet/ });
    expect(comet.getAttribute("href")).toBe(`/admin/cattle/${id(2)}#papers`);
    expect(comet.textContent).toContain("On the show string");
    expect(screen.getByRole("link", { name: /Willow/ }).textContent).toContain(
      "Intact, 18 months or older",
    );
  });
});
