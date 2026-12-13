import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BreederPages } from "../app/(breeder)/breeder/_components/breeder-pages";

/**
 * The way between the breeder's pages (audit G4): every page is one tap from
 * the other two, by address, and never offers the page he is already on.
 */
describe("BreederPages", () => {
  const links = () =>
    screen.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")]);

  it("offers his breeding page and the office from the groups page", () => {
    render(<BreederPages here="/breeder/groups" />);
    expect(links()).toEqual([
      ["Breeding", "/breeder"],
      ["Office", "/breeder/office"],
    ]);
    expect(screen.getByRole("navigation", { name: "Other pages" })).toBeInTheDocument();
  });

  it("offers his breeding page and the groups from the office", () => {
    render(<BreederPages here="/breeder/office" />);
    expect(links()).toEqual([
      ["Breeding", "/breeder"],
      ["Groups", "/breeder/groups"],
    ]);
  });
});
