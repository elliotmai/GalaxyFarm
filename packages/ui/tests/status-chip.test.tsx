import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { safetyScale } from "@galaxy-farm/config/tailwind";

import { StatusChip, type StatusKind } from "../src/primitives/status-chip.js";

const KINDS: readonly [StatusKind, string][] = [
  ["due", "Due"],
  ["overdue", "Overdue"],
  ["heat", "In heat"],
  ["withheld", "Withheld"],
  ["done", "Done"],
  ["info", "Info"],
  ["danger", "Do not enter"],
  ["neutral", "Note"],
];

describe("StatusChip", () => {
  for (const [kind, word] of KINDS) {
    it(`${kind} says its word, so color is never the only signal`, () => {
      render(<StatusChip kind={kind} />);
      expect(screen.getByText(word)).toBeInTheDocument();
    });
  }

  it("draws an icon beside the word and hides it from a screen reader", () => {
    const { container } = render(<StatusChip kind="withheld" />);
    const icon = container.querySelector("svg");
    expect(icon).not.toBeNull();
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
  });

  it("takes its own word when a screen says something more specific", () => {
    render(<StatusChip kind="withheld" label="Milk out until Friday" />);
    expect(screen.getByText("Milk out until Friday")).toBeInTheDocument();
    expect(screen.queryByText("Withheld")).not.toBeInTheDocument();
  });

  it("uses the safety scale's level-5 fill for danger, not a new red", () => {
    const { container } = render(<StatusChip kind="danger" />);
    const chip = container.querySelector("[data-status='danger']") as HTMLElement;
    expect(chip.style.backgroundColor).toBe(
      // jsdom normalizes hex to rgb()
      hexToRgb(safetyScale[5].color),
    );
  });

  it("marks its kind on the element so a screen can be checked for it", () => {
    const { container } = render(<StatusChip kind="done" />);
    expect(container.querySelector("[data-status='done']")).not.toBeNull();
  });
});

function hexToRgb(hex: string): string {
  const value = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => Number.parseInt(value.slice(i, i + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}
