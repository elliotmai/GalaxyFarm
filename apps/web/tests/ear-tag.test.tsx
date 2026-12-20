// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { Animal } from "@galaxy-farm/core";
import { TAG_SWATCH, coatTone } from "@galaxy-farm/ui";

import { flagFor, stripFor } from "../app/(admin)/admin/cattle/_components/herd-row.js";
import { EarTag, RowTag, type EarTagAnimal } from "../app/_components/ear-tag.js";
import { TagTile } from "../app/_components/tag-tile.js";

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

  it("shows what the tag says, not the name we call her", () => {
    render(
      <EarTag
        animal={{
          name: undefined,
          callName: "Philly",
          nameParts: ["callName"],
          tagNumber: "Paisley",
          tagColor: "green",
          color: "Black",
        }}
      />,
    );
    expect(tagColor("Paisley")).toBe(TAG_SWATCH.green.bg);
    expect(screen.queryByText("Philly")).toBeNull();
  });

  it("draws the tag-says text over her number and her name", () => {
    render(
      <EarTag
        animal={{ name: "Cassiopeia", tagNumber: "601P", tagSays: "Cass", tagColor: "yellow" }}
      />,
    );
    expect(tagColor("Cass")).toBe(TAG_SWATCH.yellow.bg);
    expect(screen.queryByText("601P")).toBeNull();
    expect(screen.queryByText("Cassiopeia")).toBeNull();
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

  it("is her letter when she goes by a name and has no tag text", () => {
    render(
      <RowTag
        animal={{ name: "Paisley", nameParts: ["name"], tagNumber: undefined, tagColor: "pink" }}
      />,
    );
    // A tag is in her ear, so her letter is on a paper tag.
    expect(tagOf("P")).not.toBeNull();
    expect(tagColor("P")).toBe("");
  });

  it("is a dash for one with no tag and no name", () => {
    render(<RowTag animal={{ name: undefined, tagNumber: undefined, tagColor: undefined }} />);
    expect(tagOf("–")).toBeNull();
  });
});

describe("a tag in the herd grid (look K3)", () => {
  it("sets our own cow's name first, her number under it, on her tag's color", () => {
    render(
      <TagTile
        animal={{ name: "Juniper", tagNumber: "88", tagColor: "yellow", ownership: "own" }}
        href="/admin/cattle/x"
        name="Juniper 88"
      />,
    );
    const link = screen.getByRole("link", { name: "Juniper 88" });
    expect(link.querySelector("[data-tag-lead]")?.textContent).toBe("Juniper");
    expect(tagColor("Juniper")).toBe(TAG_SWATCH.yellow.bg);
    expect(tagOf("88")).toBe(tagOf("Juniper"));
    expect(link.querySelector("[data-owner-band]")).toBeNull();
  });

  it("keeps a customer's number first, with her owner's band in the owner's color", () => {
    render(
      <TagTile
        animal={{ ...green75, name: "Clover", ownership: "client" }}
        href="/admin/cattle/x"
        name="Aldous Green 75"
        owner={{ name: "Aldous", swatch: { bg: "#0F6B6B", ink: "#FFFFFF" } }}
      />,
    );
    const link = screen.getByRole("link", { name: "Aldous Green 75" });
    // Her own name is not led with: a customer's cow goes by her tag and her owner.
    expect(link.querySelector("[data-tag-lead]")).toBeNull();
    const band = link.querySelector<HTMLElement>("[data-owner-band]");
    expect(band?.textContent).toBe("Aldous");
    expect(band?.style.backgroundColor).toBe(rgb("#0F6B6B"));
    // The band is on the tag, and the tag keeps its own color.
    expect(tagOf("Aldous")).toBe(tagOf("75"));
    expect(tagColor("75")).toBe(TAG_SWATCH.green.bg);
  });

  it("keeps both tags of a named cow, her name on the first", () => {
    render(
      <TagTile
        animal={{
          name: "Juniper",
          tagNumber: "88",
          tagColor: "yellow",
          secondTag: "1204",
          secondTagColor: "blue",
          ownership: "own",
        }}
        href="/admin/cattle/x"
        name="Juniper 88"
      />,
    );
    expect(tagColor("Juniper")).toBe(TAG_SWATCH.yellow.bg);
    expect(screen.getByText("1204").style.backgroundColor).toBe(rgb(TAG_SWATCH.blue.bg));
    expect(screen.getByText("88")).toBeTruthy();
  });

  it("says whose she is in the link's name when her title does not", () => {
    render(
      <TagTile
        animal={{ ...green75, ownership: "client" }}
        href="/admin/cattle/x"
        name="Green 75"
        owner={{ name: "Aldous", swatch: { bg: "#0F6B6B", ink: "#FFFFFF" } }}
        strip={{ tone: "action", label: "Due Mon" }}
      />,
    );
    expect(screen.getByRole("link", { name: "Green 75, Aldous, Due Mon" })).toBeTruthy();
  });

  it("says what is up on a strip, and in the link's name", () => {
    render(
      <TagTile
        animal={{ name: "Juniper", tagNumber: "88", tagColor: "yellow", ownership: "own" }}
        href="/admin/cattle/x"
        name="Juniper 88"
        strip={{ tone: "danger", label: "Withdrawal" }}
      />,
    );
    const link = screen.getByRole("link", { name: "Juniper 88, Withdrawal" });
    expect(link.querySelector("[data-tag-strip]")?.getAttribute("data-tag-strip")).toBe("danger");
    expect(tagOf("Withdrawal")).toBe(tagOf("Juniper"));
  });

  it("puts the bands on a plain plate when nothing is in her ear", () => {
    render(
      <TagTile
        animal={{ name: "Philly", tagNumber: undefined, tagColor: undefined, ownership: "own" }}
        href="/admin/cattle/x"
        name="Philly"
        strip={{ tone: "action", label: "Due Mon" }}
      />,
    );
    const plate = screen.getByText("Philly").closest("[data-no-tag]");
    expect(plate?.contains(screen.getByText("Due Mon"))).toBe(true);
  });

  it("is drawn as it always was when given neither a name nor a band", () => {
    const plain = render(<EarTag animal={green75} />).container.innerHTML;
    cleanup();
    const asked = render(<EarTag animal={green75} lead={undefined} foot={undefined} />).container
      .innerHTML;
    expect(asked).toBe(plain);
    expect(plain).not.toContain("flex-col items-center justify-center py-0.5");
  });
});

describe("the strip a flag becomes", () => {
  const cow = { status: "active", safetyLevel: 2 } as Animal;
  const at = new Date("2026-06-01T12:00:00Z");
  const flag = (fields: Partial<Parameters<typeof flagFor>[0]>) =>
    flagFor({ animal: cow, withdrawn: false, unplaced: false, due: undefined, now: at, ...fields });

  it("is loud for a withdrawal, a handful and a calving, and quiet about paperwork", () => {
    expect(stripFor(flag({ withdrawn: true }), true)).toEqual({
      tone: "danger",
      label: "Withdrawal",
    });
    expect(stripFor(flag({ animal: { ...cow, safetyLevel: 5 } as Animal }), true)?.tone).toBe(
      "danger",
    );
    expect(stripFor(flag({ due: new Date("2026-06-02T12:00:00Z") }), true)).toEqual({
      tone: "action",
      label: "Due tomorrow",
    });
    // No pen, and a boarder, are said by the group she is under and her owner's band.
    expect(stripFor(flag({ unplaced: true }), true)).toBeUndefined();
    expect(
      stripFor(flag({ animal: { ...cow, status: "boarding" } as Animal }), true),
    ).toBeUndefined();
    expect(stripFor(undefined, true)).toBeUndefined();
  });

  it("says that one has left", () => {
    const sold = { ...cow, status: "sold" } as Animal;
    expect(stripFor(flag({ animal: sold }), false)).toEqual({ tone: "neutral", label: "Sold" });
  });
});
