// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { TAG_SWATCH, coatTone } from "@galaxy-farm/ui";

import { EarTag, RowTag, type EarTagAnimal } from "../app/_components/ear-tag.js";

afterEach(cleanup);

/** jsdom gives colors back as rgb(); compare on that. */
function rgb(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

const green75: EarTagAnimal = {
  name: undefined,
  tagNumber: "75",
  tagColor: "green",
  color: "Black baldie",
};

describe("an ear tag tile (decision 80)", () => {
  it("shows her tag number on the tag's color, on her coat", () => {
    const { container } = render(<EarTag animal={green75} />);
    const number = screen.getByText("75");
    expect(number.style.backgroundColor).toBe(rgb(TAG_SWATCH.green.bg));
    const coat = container.querySelector("[data-coat]") as HTMLElement;
    expect(coat.getAttribute("data-coat")).toBe("face");
    expect(coat.style.backgroundColor).toBe(rgb(coatTone("black", "x").bg));
    expect(coat.contains(number)).toBe(true);
  });

  it("draws a mixed coat as mixed", () => {
    const { container } = render(<EarTag animal={{ ...green75, color: "Red and white" }} />);
    const coat = container.querySelector("[data-coat]") as HTMLElement;
    expect(coat.getAttribute("data-coat")).toBe("two");
    expect(coat.style.backgroundImage).toContain("linear-gradient");
  });

  it("shows her name, not her tag, when she goes by a name", () => {
    render(
      <EarTag
        animal={{
          name: "Paisley",
          callName: "Philly",
          nameParts: ["callName"],
          tagNumber: "12",
          tagColor: "pink",
          color: "Red",
        }}
      />,
    );
    const name = screen.getByText("Philly");
    // The plate is plain: a pink tile would say her tag is how she is known.
    expect(name.style.backgroundColor).toBe("");
    expect(screen.queryByText("12")).toBeNull();
  });

  it("keeps our own named cow's tag on the tile", () => {
    render(<EarTag animal={{ name: "Andromeda", tagNumber: "6001A", tagColor: "yellow" }} />);
    expect(screen.getByText("6001A").style.backgroundColor).toBe(rgb(TAG_SWATCH.yellow.bg));
    expect(screen.queryByText("Andromeda")).toBeNull();
  });

  it("makes up no coat when none is on file", () => {
    const { container } = render(
      <EarTag animal={{ name: undefined, tagNumber: "9", tagColor: "blue" }} />,
    );
    expect(container.querySelector("[data-coat]")).toBeNull();
    expect(screen.getByText("9").style.backgroundColor).toBe(rgb(TAG_SWATCH.blue.bg));
  });

  it("borders a show calf's tag in the color she was given", () => {
    const { container } = render(
      <EarTag
        animal={{ name: undefined, tagNumber: "9", tagColor: "blue", halterColor: "#6A3FA0" }}
      />,
    );
    const border = container.querySelector<HTMLElement>("[data-show-color]");
    expect(border?.style.border).toContain("3px solid");
    expect(container.querySelector("[data-show-color]")?.textContent).toBe("9");
    cleanup();
    const row = render(
      <RowTag
        animal={{ name: undefined, tagNumber: "9", tagColor: "blue", halterColor: "#6A3FA0" }}
      />,
    );
    expect(row.container.querySelector("[data-show-color]")).not.toBeNull();
  });

  it("makes up no coat from words with no color in them", () => {
    const { container } = render(
      <EarTag animal={{ name: undefined, tagNumber: "9", tagColor: "blue", color: "Mottled" }} />,
    );
    expect(container.querySelector("[data-coat]")).toBeNull();
  });

  it("names one with no tag number, and keeps a tag color that is on file", () => {
    render(<EarTag animal={{ name: "Juno", tagNumber: undefined, tagColor: "blue" }} />);
    expect(screen.getByText("Juno").style.backgroundColor).toBe(rgb(TAG_SWATCH.blue.bg));
  });

  it("says No tag for one with nothing to go by", () => {
    render(<EarTag animal={{ name: undefined, tagNumber: undefined, tagColor: undefined }} />);
    expect(screen.getByText("No tag")).toBeTruthy();
  });

  it("splits two tags, each in its own color", () => {
    render(<EarTag animal={{ ...green75, secondTag: "1204", secondTagColor: "yellow" }} />);
    expect(screen.getByLabelText("Tags 75 and 1204")).toBeTruthy();
    expect(screen.getByText("1204").style.backgroundColor).toBe(rgb(TAG_SWATCH.yellow.bg));
  });
});

describe("a tag in a list row", () => {
  it("is her tag in its color on a square of her coat", () => {
    const { container } = render(<RowTag animal={green75} />);
    expect(screen.getByText("75").style.backgroundColor).toBe(rgb(TAG_SWATCH.green.bg));
    expect(container.querySelector("[data-coat]")?.getAttribute("data-coat")).toBe("face");
  });

  it("is her letter when she goes by a name", () => {
    render(
      <RowTag
        animal={{ name: "Paisley", nameParts: ["name"], tagNumber: "12", tagColor: "pink" }}
      />,
    );
    expect(screen.getByText("P")).toBeTruthy();
    expect(screen.queryByText("12")).toBeNull();
  });

  it("is a dash for one with no tag and no name", () => {
    render(<RowTag animal={{ name: undefined, tagNumber: undefined, tagColor: undefined }} />);
    expect(screen.getByText("–")).toBeTruthy();
  });
});
