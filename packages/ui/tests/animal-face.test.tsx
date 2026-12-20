import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  AnimalFace,
  AnimalRow,
  COLLAR_SWATCH,
  TAG_SWATCH,
  coatTone,
  faceOf,
} from "../src/primitives/animal-face.js";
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
    // The tag is the real shape (neck and hole), in the tag's own color.
    const tag = screen.getByText("75").closest<HTMLElement>("[data-tag-shape]");
    expect(tag?.getAttribute("data-tag-shape")).toBe("xs");
    expect(tag?.style.getPropertyValue("--gf-tag-bg")).toBe(TAG_SWATCH.green.bg);
    expect(container.textContent).not.toContain("J");

    rerender(<AnimalFace name="Juno" />);
    expect(screen.getByRole("img", { name: "Juno" }).textContent).toBe("J");
  });

  it("says which coat it drew, for a mixed one too", () => {
    const { container, rerender } = render(<AnimalFace name="Juno" coat="Red" />);
    expect(container.querySelector("[data-coat]")?.getAttribute("data-coat")).toBe("solid");
    rerender(<AnimalFace name="Juno" coat="Black baldie" />);
    expect(container.querySelector("[data-coat]")?.getAttribute("data-coat")).toBe("face");
  });
});

describe("her face off her own record", () => {
  it("shows her ear tag in its color when she goes by her tag", () => {
    const face = faceOf(
      { name: undefined, tagNumber: "75", tagColor: "green", color: "Black baldie" },
      "Waller Green 75",
    );
    expect(face).toEqual({
      name: "Waller Green 75",
      coat: "Black baldie",
      decorative: true,
      tag: { number: "75", color: "green" },
    });
  });

  it("shows her own letter, not her tag and not her owner's, when she goes by a name", () => {
    const face = faceOf(
      {
        name: "Paisley",
        callName: "Philly",
        nameParts: ["callName"],
        tagNumber: undefined,
        tagColor: "pink",
        color: "Red and white",
      },
      "Petty Philly",
    );
    expect(face).toEqual({
      name: "Petty Philly",
      coat: "Red and white",
      decorative: true,
      goesBy: "Philly",
    });

    render(<AnimalFace {...face} />);
    // Her name is written beside the face, so the face itself says nothing.
    expect(screen.queryByRole("img")).toBeNull();
    const tile = document.querySelector("[data-face]") as HTMLElement;
    expect(tile.getAttribute("aria-hidden")).toBe("true");
    expect(tile.textContent).toBe("P");
    expect(tile.querySelector("[data-coat]")?.getAttribute("data-coat")).toBe("two");
  });

  it("keeps our own named cow's tag on her face", () => {
    expect(
      faceOf({ name: "Andromeda", tagNumber: "6001A", tagColor: "yellow" }, "Andromeda 6001A").tag,
    ).toEqual({ number: "6001A", color: "yellow" });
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
    "dark red",
    "silver",
    "smoky",
    "charcoal",
    "cream",
    "tan",
    "chocolate",
    "blue roan",
    "red and white",
    "white and black",
    "brindle",
    "spotted",
    "gold",
    "buckskin",
    "fawn",
    "orange",
    "bay",
    "liver",
    "reddish brown",
    "white roan",
    "black brindle",
    // Pets (Eli, 2026-12-16).
    "orange tabby",
    "gray tabby",
    "calico",
    "tortie",
    "tuxedo",
    "blue merle",
    "ginger",
    "sable",
    "seal point",
    "seal",
    "blue point",
    "chocolate point",
    "", // no coat on file, so a hashed fallback
    "something the farm invented",
  ];

  for (const coat of coats) {
    it(`reads at AA on the coat "${coat}"`, () => {
      const tone = coatTone(coat, "Juno");
      expect(contrastRatio(tone.ink, tone.bg)).toBeGreaterThanOrEqual(4.5);
    });
  }

  it("draws a seal point as a cream body with dark points", () => {
    const tone = coatTone("seal point", "Miso");
    expect(tone.pattern).toBe("points");
    expect(tone.bg).toBe("#EADFC8");
    expect(tone.style.backgroundImage).toContain("#3B2C26");
    expect(tone.known).toBe(true);
    expect(coatTone("blue point", "Miso").style.backgroundImage).toContain("#66727F");
  });

  it("reads at AA on every fallback tone", () => {
    const seen = new Set<string>();
    for (let index = 0; index < 200; index += 1) {
      const tone = coatTone(undefined, `cow ${index}`);
      seen.add(tone.bg);
      expect(contrastRatio(tone.ink, tone.bg)).toBeGreaterThanOrEqual(4.5);
    }
    expect(seen.size).toBe(6);
  });

  it("reads a shade word as a shade, not a second color", () => {
    expect(coatTone("Reddish brown", "x")).toMatchObject({
      pattern: "solid",
      bg: coatTone("brown", "x").bg,
    });
    expect(coatTone("Reddish", "x").bg).toBe(coatTone("red", "x").bg);
  });

  it("says when the ground is made up", () => {
    expect(coatTone("Mottled", "x").known).toBe(false);
    expect(coatTone(undefined, "x").known).toBe(false);
    expect(coatTone("Spotted", "x").known).toBe(false);
    expect(coatTone("Roan", "x").known).toBe(true);
    expect(coatTone("Black baldie", "x").known).toBe(true);
  });

  it("keeps hair through the coat showing on a light ground and a dark one", () => {
    expect(coatTone("White roan", "x").style.backgroundImage).toContain("rgba(30, 24, 20");
    expect(coatTone("Blue roan", "x").style.backgroundImage).toContain("rgba(250, 247, 240");
    expect(coatTone("Black brindle", "x").style.backgroundImage).toContain("rgba(250, 247, 240");
    expect(coatTone("Brindle", "x").style.backgroundImage).toContain("rgba(30, 24, 20");
  });

  it("sets the letter on a clear patch when hair runs through the coat", () => {
    render(<AnimalFace name="Juno" coat="Blue roan" />);
    expect(screen.getByText("J").style.backgroundColor).not.toBe("");
  });

  it("borders a show calf's face in the color she was given", () => {
    const face = faceOf(
      { name: "Comet", tagNumber: undefined, tagColor: undefined, halterColor: "#6A3FA0" },
      "Comet",
    );
    expect(face.showColor).toBe("#6A3FA0");
    render(<AnimalFace {...face} />);
    const tile = document.querySelector("[data-face]") as HTMLElement;
    expect(tile.style.border).toContain("3px solid");
    expect(tile.getAttribute("data-show-color")).toBe("#6A3FA0");
    // No color given, no border.
    expect(faceOf({ name: "Juno", tagNumber: undefined, tagColor: undefined }, "Juno")).toEqual({
      name: "Juno",
      coat: undefined,
      decorative: true,
      goesBy: "Juno",
    });
  });

  it("draws no letter for a record whose animal is gone", () => {
    expect(faceOf(undefined, "Unknown")).toEqual({
      name: "Unknown",
      goesBy: "?",
      decorative: true,
    });
  });

  it("gives the same animal the same fallback every time", () => {
    expect(coatTone(undefined, "Juno")).toEqual(coatTone(undefined, "juno"));
  });

  it("picks the coat from the farm's own words, not from the name", () => {
    expect(coatTone("black baldie", "Juno").bg).toBe(coatTone("black", "Other").bg);
  });

  const RED = coatTone("red", "x").bg;
  const BLACK = coatTone("black", "x").bg;
  const WHITE = coatTone("white", "x").bg;
  const GRAY = coatTone("gray", "x").bg;

  it("draws one color as one color", () => {
    for (const coat of ["Red", "black", "Light red", "reddish", "Blonde"]) {
      const tone = coatTone(coat, "Juno");
      expect(tone.pattern).toBe("solid");
      expect(tone.style).toEqual({ backgroundColor: tone.bg });
    }
    // The shade, not the word inside it.
    expect(coatTone("light red", "x").bg).not.toBe(RED);
    expect(coatTone("dark red", "x").bg).not.toBe(RED);
  });

  it("draws two colors as two, the first one the ground", () => {
    const pied = coatTone("Red and white", "Juno");
    expect(pied).toMatchObject({ pattern: "two", bg: RED });
    expect(pied.style.backgroundImage).toContain(WHITE);
    // Gray was read as white before, because "white" came first in the list.
    expect(coatTone("gray and white", "Juno")).toMatchObject({ pattern: "two", bg: GRAY });
    expect(coatTone("white/black", "Juno")).toMatchObject({ pattern: "two", bg: WHITE });
    expect(coatTone("white/black", "Juno").style.backgroundImage).toContain(BLACK);
  });

  it("draws a white face on the body's color", () => {
    for (const coat of ["Black baldie", "black baldy", "black, white face", "Black whiteface"]) {
      const tone = coatTone(coat, "Juno");
      expect(tone).toMatchObject({ pattern: "face", bg: BLACK });
      expect(tone.style.backgroundImage).toContain(WHITE);
    }
    // The body is the color that is not the face, whichever was written first.
    expect(coatTone("White face, red", "Juno")).toMatchObject({ pattern: "face", bg: RED });
  });

  it("draws roan, brindle and spots as what they are, not as a made-up tone", () => {
    expect(coatTone("Red roan", "Juno")).toMatchObject({ pattern: "roan", bg: RED });
    // A roan with no color said is a red one; a blue roan is not a tag's blue.
    expect(coatTone("roan", "Juno")).toMatchObject({ pattern: "roan", bg: RED });
    expect(coatTone("Blue roan", "Juno").pattern).toBe("roan");
    expect(coatTone("Blue roan", "Juno").bg).not.toBe(TAG_SWATCH.blue.bg);
    expect(coatTone("Brindle", "Juno").pattern).toBe("brindle");
    expect(coatTone("Brindle", "Juno").bg).toBe(coatTone("brindle", "Somebody else").bg);
    expect(coatTone("black with white spots", "Juno")).toMatchObject({
      pattern: "spots",
      bg: BLACK,
    });
    // White patches on a white coat would not show.
    expect(coatTone("white spotted", "Juno").style.backgroundImage).toContain(BLACK);
  });

  it("draws a pet's coat words as what they are", () => {
    expect(coatTone("orange tabby", "Moth").pattern).toBe("brindle");
    expect(coatTone("calico", "Moth")).toMatchObject({ pattern: "spots", bg: WHITE });
    expect(coatTone("tortie", "Moth")).toMatchObject({ pattern: "spots", bg: BLACK });
    expect(coatTone("tuxedo", "Moth")).toMatchObject({ pattern: "face", bg: BLACK });
    expect(coatTone("blue merle", "Blue").pattern).toBe("roan");
  });

  it("keeps the marks off the middle of the tile, where her letter is read", () => {
    // A second color starts two thirds of the way across the diagonal.
    expect(coatTone("red and white", "x").style.backgroundImage).toMatch(/transparent 0 66%/);
    // A blaze stops a third of the way down.
    expect(coatTone("black baldie", "x").style.backgroundImage).toMatch(/30% 34% at 50% 0%/);
  });

  for (const [color, swatch] of Object.entries(TAG_SWATCH)) {
    it(`${color} tag reads at AA`, () => {
      expect(contrastRatio(swatch.ink, swatch.bg)).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe("a dog's collar (Eli, 2026-12-16)", () => {
  it("draws the collar as a band across the foot of his face", () => {
    const { container } = render(<AnimalFace name="Blue" coat="black" collar="red" />);
    const band = container.querySelector("[data-collar]") as HTMLElement;
    expect(band.dataset.collar).toBe("red");
    expect(band.style.backgroundColor).not.toBe("");
  });

  it("comes off his record through faceOf, and no collar draws none", () => {
    expect(
      faceOf({ species: "dog", name: "Blue", collarColor: "blue" } as never, "Blue").collar,
    ).toBe("blue");
    const { container } = render(<AnimalFace name="Moth" coat="black" />);
    expect(container.querySelector("[data-collar]")).toBeNull();
  });

  for (const [color, swatch] of Object.entries(COLLAR_SWATCH)) {
    it(`draws a ${color} collar in a real color`, () => {
      expect(swatch.bg).toMatch(/^#[0-9A-Fa-f]{6}$/);
    });
  }
});

describe("the number on her face (audit C5)", () => {
  it("is set at 12px or more at every size, never a made-up smaller one", () => {
    for (const size of ["sm", "md", "lg"] as const) {
      const { container, unmount } = render(
        <AnimalFace name="Juno" size={size} tag={{ number: "6001A", color: "yellow" }} />,
      );
      const panel = screen.getByText("6001A").parentElement as HTMLElement;
      expect(panel.className).toMatch(/\btext-(xs|sm)\b/);
      expect(container.innerHTML).not.toMatch(/text-\[\d/);
      unmount();
    }
  });

  it("lets a long number hang past the small face instead of shrinking or cutting it", () => {
    const { rerender } = render(
      <AnimalFace name="Juno" size="sm" tag={{ number: "6001A", color: "yellow" }} />,
    );
    expect(screen.getByRole("img", { name: "Juno" }).className).not.toContain("overflow-hidden");
    expect(screen.getByText("6001A").closest("[data-tag-shape]")?.className).toContain("w-max");

    // A short number, and any number on a bigger face, stays inside the square.
    rerender(<AnimalFace name="Juno" size="sm" tag={{ number: "75", color: "green" }} />);
    expect(screen.getByRole("img", { name: "Juno" }).className).toContain("overflow-hidden");
    rerender(<AnimalFace name="Juno" size="md" tag={{ number: "6001A", color: "yellow" }} />);
    expect(screen.getByRole("img", { name: "Juno" }).className).toContain("overflow-hidden");
  });
});
