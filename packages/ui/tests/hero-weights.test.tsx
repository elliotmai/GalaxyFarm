import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Card } from "../src/primitives/surfaces.js";
import { HeroStat, NeedRow } from "../src/primitives/hero.js";

describe("Card weights", () => {
  it("keeps the look a card has always had when no weight is given", () => {
    const { container } = render(<Card title="Herd">body</Card>);
    const section = container.querySelector("section") as HTMLElement;
    expect(section.className).toContain("shadow-card");
    expect(section.className).toContain("bg-panel");
  });

  it("draws an action card filled with the accent, and a record card plain", () => {
    const { container, rerender } = render(
      <Card title="Due" weight="action">
        body
      </Card>,
    );
    let section = container.querySelector("section") as HTMLElement;
    expect(section.className).toContain("bg-action");
    expect(section.className).not.toContain("border-rule");

    rerender(
      <Card title="Due" weight="record">
        body
      </Card>,
    );
    section = container.querySelector("section") as HTMLElement;
    expect(section.className).toContain("border-rule");
    expect(section.className).not.toContain("shadow-card");
  });

  it("draws a reference as ruled content, with no box", () => {
    const { container } = render(
      <Card title="Notes" weight="reference">
        body
      </Card>,
    );
    const section = container.querySelector("section") as HTMLElement;
    expect(section.className).toContain("border-t");
    expect(section.className).not.toContain("bg-panel");
    expect(section.className).not.toContain("rounded-density");
  });
});

describe("HeroStat", () => {
  it("sets the number in the figure style, with its sub line under it", () => {
    render(<HeroStat label="On the place" value="42" sub="3 due this week" />);
    const figure = screen.getByText("42");
    expect(figure.className).toContain("gf-figure");
    expect(screen.getByText("3 due this week")).toBeInTheDocument();
  });
});

describe("NeedRow", () => {
  it("is a title, a detail and one button", () => {
    render(
      <NeedRow
        icon={<span>icon</span>}
        kind="heat"
        title="Breed Juno"
        sub="Heat seen at 6am"
        action={<button type="button">Bred her</button>}
      />,
    );
    expect(screen.getByText("Breed Juno")).toBeInTheDocument();
    expect(screen.getByText("Heat seen at 6am")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bred her" })).toBeInTheDocument();
  });
});
