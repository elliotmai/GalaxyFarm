import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AnimalFace, AnimalRow, TAG_SWATCH, coatTone } from "../src/primitives/animal-face.js";
import { contrastRatio } from "../src/tokens/contrast.js";

/**
 * Faces and rows (redesign: visual 2).
 *
 * The rules that are easy to break in a list: our cattle lead with their name,
 * customer cattle show the owner, nothing draws a species icon, the photo
 * reserves its space, and every tag and coat tone reads at AA.
 */

describe("AnimalRow", () => {
  it("leads with the name for our own cattle, with no owner line", () => {
    const { container } = render(
      <AnimalRow
        face={{ name: "Juno", coat: "red", tag: { number: "6001A", color: "yellow" } }}
        title="Juno 6001A"
        sub="Red · Maine-Anjou"
      />,
    );

    expect(screen.getByText("Juno 6001A")).toBeInTheDocument();
    expect(screen.getByText("Red · Maine-Anjou")).toBeInTheDocument();
    // No owner line: nothing between the name and the sub.
    expect(container.querySelectorAll("[data-owner]").length).toBe(0);
  });

  it("shows the owner under a customer's animal, with her tag", () => {
    render(
      <AnimalRow
        face={{ name: "Green 75", tag: { number: "75", color: "green" } }}
        title="Green 75"
        owner="Waller"
      />,
    );

    expect(screen.getByText("Green 75")).toBeInTheDocument();
    expect(screen.getByText("Waller")).toBeInTheDocument();
  });

  it("draws no species icon in a row, because a row never says what the animal is", () => {
    const { container } = render(
      <AnimalRow face={{ name: "Juno" }} title="Juno" sub="Cow" owner="Haney" />,
    );
    expect(container.querySelector("svg")).toBeNull();
  });

  it("puts the chip and the one action on the row, and only those", () => {
    render(
      <AnimalRow
        face={{ name: "Juno" }}
        title="Juno"
        chip={<span>Due today</span>}
        action={<button type="button">Log</button>}
      />,
    );
    expect(screen.getByText("Due today")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log" })).toBeInTheDocument();
  });
});

describe("AnimalFace", () => {
  it("is named for its animal, so a screen reader gets her, not a picture", () => {
    render(<AnimalFace name="Juno" />);
    expect(screen.getByRole("img", { name: "Juno" })).toBeInTheDocument();
  });

  it("lazy-loads a photo at its own size, so the space is reserved before it lands", () => {
    const { container } = render(<AnimalFace name="Juno" photoUrl="/p/juno.jpg" size="lg" />);
    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    expect(img?.getAttribute("loading")).toBe("lazy");
    expect(img?.getAttribute("decoding")).toBe("async");
    expect(img?.getAttribute("width")).toBe("88");
    expect(img?.getAttribute("height")).toBe("88");
  });

  it("shows her tag in its tag color when she has one, and the initial when she has none", () => {
    const { container, rerender } = render(
      <AnimalFace name="Juno" tag={{ number: "75", color: "green" }} />,
    );
    const pill = screen.getByText("75");
    expect(pill.style.backgroundColor).toBe(hex(TAG_SWATCH.green.bg));
    expect(container.textContent).not.toContain("J");

    rerender(<AnimalFace name="Juno" />);
    expect(screen.getByRole("img", { name: "Juno" }).textContent).toBe("J");
  });

  it("is one of three sizes, each with a square it reserves", () => {
    for (const [size, px] of [
      ["sm", "40"],
      ["md", "56"],
      ["lg", "88"],
    ] as const) {
      const { container, unmount } = render(
        <AnimalFace name="Juno" photoUrl="/x.jpg" size={size} />,
      );
      expect(container.querySelector("img")?.getAttribute("width")).toBe(px);
      unmount();
    }
  });
});

describe("coat and tag tones", () => {
  const coats = [
    "light red",
    "red",
    "black",
    "white",
    "gray",
    "yellow",
    "blond",
    "dun",
    "brown",
    "", // no coat on file, so a hashed fallback
    "something the farm invented",
  ];

  for (const coat of coats) {
    it(`reads at AA on the coat "${coat}"`, () => {
      const tone = coatTone(coat, "Juno");
      expect(contrastRatio(tone.ink, tone.bg)).toBeGreaterThanOrEqual(4.5);
    });
  }

  it("gives the same animal the same fallback every time", () => {
    expect(coatTone(undefined, "Juno")).toEqual(coatTone(undefined, "juno"));
  });

  it("picks the coat from the farm's own words, not from the name", () => {
    expect(coatTone("black baldie", "Juno").bg).toBe(coatTone("black", "Other").bg);
  });

  for (const [color, swatch] of Object.entries(TAG_SWATCH)) {
    it(`${color} tag reads at AA`, () => {
      expect(contrastRatio(swatch.ink, swatch.bg)).toBeGreaterThanOrEqual(4.5);
    });
  }
});

function hex(value: string): string {
  const v = value.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => Number.parseInt(v.slice(i, i + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}
