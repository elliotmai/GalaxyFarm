import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const pathname = vi.hoisted(() => ({ current: "/account" }));

vi.mock("next/navigation", () => ({
  usePathname: () => pathname.current,
}));

const { AccountNav } = await import("../app/(account)/_components/account-nav.js");

beforeEach(() => {
  pathname.current = "/account";
});

function tabs() {
  return within(screen.getByRole("navigation", { name: "Your account" })).getAllByRole("link");
}

describe("customer portal nav", () => {
  it("has five tabs in order, with Paperwork and no Show calves", () => {
    render(<AccountNav />);

    expect(tabs().map((link) => link.textContent)).toEqual([
      "Home",
      "My cattle",
      "Requests",
      "Paperwork",
      "Profile",
    ]);
    expect(screen.queryByRole("link", { name: "Show calves" })).toBeNull();
  });

  it("points Paperwork at its own page and every tab at a 44 px target", () => {
    render(<AccountNav />);

    expect(screen.getByRole("link", { name: "Paperwork" })).toHaveAttribute(
      "href",
      "/account/paperwork",
    );
    for (const link of tabs()) expect(link.className).toContain("min-h-target");
  });

  it.each([
    ["/account/paperwork", "Paperwork"],
    ["/account/forms", "Paperwork"],
    ["/account/forms/boarding-agreement", "Paperwork"],
    ["/account/invoices", "Paperwork"],
    ["/account/animals/01ANIMAL", "My cattle"],
    ["/account/requests/new", "Requests"],
    ["/account", "Home"],
  ])("marks the tab for %s as the current page", (path, label) => {
    pathname.current = path;
    render(<AccountNav />);

    const current = tabs().filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual([label]);
  });

  it("marks Home only on the home page itself", () => {
    pathname.current = "/account/profile";
    render(<AccountNav />);

    expect(screen.getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "Profile" })).toHaveAttribute("aria-current", "page");
  });

  it("marks the current tab by its bar as well as its color", () => {
    pathname.current = "/account/requests";
    render(<AccountNav />);

    expect(screen.getByRole("link", { name: "Requests" }).className).toContain("border-action");
    expect(screen.getByRole("link", { name: "Home" }).className).toContain("border-transparent");
  });
});
