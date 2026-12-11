// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { TAG_SWATCH, coatTone } from "@galaxy-farm/ui";

import { EarTag, RowTag, type EarTagAnimal } from "../app/_components/ear-tag.js";

afterEach(cleanup);

/** The tag she is drawn on: the real shape, with its color in `--gf-tag-bg`. */
function tagOf(text: string): HTMLElement | null {
  return screen.getByText(text).closest<HTMLElement>("[data-tag-shape]");
}
const tagColor = (text: string) => tagOf(text)?.style.getPropertyValue("--gf-tag-bg");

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
    expect(tagColor("75")).toBe(TAG_SWATCH.green.bg);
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
    // A paper tag: a pink one would say her tag is how she is known.
    expect(tagOf("Philly")).not.toBeNull();
    expect(tagColor("Philly")).toBe("");
    expect(screen.queryByText("12")).toBeNull();
  });

  it("keeps our own named cow's tag on the tile", () => {
    render(<EarTag animal={{ name: "Andromeda", tagNumber: "6001A", tagColor: "yellow" }} />);
    expect(tagColor("6001A")).toBe(TAG_SWATCH.yellow.bg);
    expect(screen.queryByText("Andromeda")).toBeNull();
  });

  it("makes up no coat when none is on file", () => {
    const { container } = render(
      <EarTag animal={{ name: undefined, tagNumber: "9", tagColor: "blue" }} />,
    );
    expect(container.querySelector("[data-coat]")).toBeNull();
    expect(tagColor("9")).toBe(TAG_SWATCH.blue.bg);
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
    expect(tagColor("Juno")).toBe(TAG_SWATCH.blue.bg);
  });

  it("says No tag for one with nothing to go by", () => {
    render(<EarTag animal={{ name: undefined, tagNumber: undefined, tagColor: undefined }} />);
    // Nothing in her ear, so no tag is drawn: a plain plate.
    expect(tagOf("No tag")).toBeNull();
    expect(screen.getByText("No tag").hasAttribute("data-no-tag")).toBe(true);
  });

  it("splits two tags, each in its own color", () => {
    render(<EarTag animal={{ ...green75, secondTag: "1204", secondTagColor: "yellow" }} />);
    expect(screen.getByLabelText("Tags 75 and 1204")).toBe(tagOf("75"));
    expect(tagColor("75")).toBe(TAG_SWATCH.green.bg);
    expect(screen.getByText("1204").style.backgroundColor).toBe(rgb(TAG_SWATCH.yellow.bg));
  });
});

describe("a tag in a list row", () => {
  it("is her tag in its color on a square of her coat", () => {
    const { container } = render(<RowTag animal={green75} />);
    expect(tagColor("75")).toBe(TAG_SWATCH.green.bg);
    expect(tagOf("75")?.getAttribute("data-tag-shape")).toBe("sm");
    expect(container.querySelector("[data-coat]")?.getAttribute("data-coat")).toBe("face");
  });

  it("is her letter when she goes by a name", () => {
    render(
      <RowTag
        animal={{ name: "Paisley", nameParts: ["name"], tagNumber: "12", tagColor: "pink" }}
      />,
    );
    // A tag is in her ear, so her letter is on a paper tag.
    expect(tagOf("P")).not.toBeNull();
    expect(tagColor("P")).toBe("");
    expect(screen.queryByText("12")).toBeNull();
  });

  it("is a dash for one with no tag and no name", () => {
    render(<RowTag animal={{ name: undefined, tagNumber: undefined, tagColor: undefined }} />);
    expect(tagOf("–")).toBeNull();
  });
});
