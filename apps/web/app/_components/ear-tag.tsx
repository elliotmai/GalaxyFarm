import type { ReactNode } from "react";

import { cardMark, type TagColor, type TaggedAnimal } from "@galaxy-farm/core";
import { TAG_EDGE, TAG_SWATCH, TagShape, coatTone, showBorder } from "@galaxy-farm/ui";

/**
 * An ear tag as it looks on the cow: its own shape, its number on its color,
 * on her coat.
 *
 * Read across a pen by color first and number second, so the color is the
 * tag's background, not a dot beside it, and her coat is the ground the tag
 * sits on, one color or mixed (decision 80). A cow with two tags shows as one
 * tag split across the middle: the first tag's color and number on top, the
 * second's underneath, so both read at a glance and she is still one button.
 *
 * One who goes by a name and not her tag ("Philly") shows that name on a paper
 * tag; one with nothing in her ear shows it on a plain plate, since no tag is
 * there to draw. A show calf's tag wears a border in the color she was given
 * (Eli, 2026-12-11).
 */

// The palette lives in the design system now, so the face and the ear tag agree.
export { TAG_SWATCH };

/** Her tags, her coat and the pieces she is called by: `taggedOf` picks them off a whole record. */
export type EarTagAnimal = TaggedAnimal;

/** What the tags say, in words, for a label or a search: "55 / 1204". */
export function tagWords(animal: EarTagAnimal): string {
  const first = animal.tagSays ?? animal.tagNumber ?? animal.name ?? "No tag";
  return animal.secondTag === undefined ? first : `${first} / ${animal.secondTag}`;
}

/** Whether a typed search matches either tag, the stand-in name, or `extra`. */
export function matchesTag(animal: EarTagAnimal, query: string, extra = ""): boolean {
  const q = query.trim().toLowerCase();
  if (q === "") return true;
  return [
    animal.tagSays,
    animal.tagNumber,
    animal.secondTag,
    animal.name,
    animal.callName,
    extra,
  ].some((value) => value !== undefined && value.toLowerCase().includes(q));
}

// A name is longer than a number, so it is set smaller and may wrap on the tag.
// The heights leave room for the tag's neck above the panel.
const SIZE = {
  md: {
    box: "min-h-12 min-w-16",
    number: "text-xl",
    name: "text-sm",
    lead: "text-base",
    half: "min-h-6 text-lg",
  },
  lg: {
    box: "min-h-14 min-w-20",
    number: "text-2xl",
    name: "text-base",
    lead: "text-lg",
    half: "min-h-7 text-xl",
  },
} as const;

/** A long number (a customer's six digits) is set at the name's size and may break, so the tag never clips it. */
function numberText(number: string, sizes: (typeof SIZE)[keyof typeof SIZE]): string {
  return number.length > 5 ? `${sizes.name} [overflow-wrap:anywhere]` : sizes.number;
}

/**
 * Her coat, when a color is on file. None on file, or words with no color in
 * them ("mottled"), gets no ground: a made-up coat would be a wrong one.
 */
export function coatOf(animal: Pick<EarTagAnimal, "color">) {
  const tone = coatTone(animal.color, "");
  return tone.known ? tone : undefined;
}

/** A tag is in her ear when a number or a color is on file for it. */
function hasTag(animal: EarTagAnimal): boolean {
  return (animal.tagSays ?? animal.tagNumber ?? "").trim() !== "" || animal.tagColor !== undefined;
}

const swatchOf = (color: TagColor | undefined) =>
  color === undefined ? undefined : TAG_SWATCH[color];

/**
 * The tag face. Fills the button it sits in; the button owns the border, the
 * selected ring and anything said under the number.
 *
 * Two things can be added to a tag for the herd grid (look K3). `lead` is her
 * name, set first on a tag that shows a number, with the number small under
 * it: our own herd goes by name. `foot` is the bands across the bottom of the
 * tag: whose she is, and what is up with her. With neither, the tag is drawn
 * as it always was.
 */
export function EarTag({
  animal,
  size = "md",
  lead,
  foot,
}: {
  readonly animal: EarTagAnimal;
  readonly size?: keyof typeof SIZE;
  readonly lead?: string | undefined;
  readonly foot?: ReactNode;
}) {
  const mark = cardMark(animal);
  const sizes = SIZE[size];
  const coat = coatOf(animal);
  const dressed = foot !== undefined && foot !== null && foot !== false;
  const named = (lead ?? "").trim();
  // With bands under it, what is written sits in its own padded box, so the
  // bands can run from edge to edge of the tag.
  const pad = (padding: string) => (dressed ? "" : padding);
  const body = (children: ReactNode, padding: string) =>
    dressed ? (
      <>
        <span
          className={`flex w-full flex-1 flex-col items-center justify-center py-0.5 ${padding}`}
        >
          {children}
        </span>
        {foot}
      </>
    ) : (
      children
    );

  let tag: ReactNode;
  if (mark.by === "name") {
    const text = mark.name !== "" ? mark.name : hasTag(animal) ? "Blank tag" : "No tag";
    const words = `${sizes.box} ${sizes.name} ${pad("px-1.5")} [overflow-wrap:anywhere] font-bold leading-tight`;
    tag = hasTag(animal) ? (
      // A name picked over her number goes on a paper tag: a pink one would say
      // her tag is how she is known. A tag with a color and no number on file
      // still shows that color.
      <TagShape
        size={size}
        swatch={
          (animal.tagSays ?? animal.tagNumber ?? "").trim() === ""
            ? swatchOf(animal.tagColor)
            : undefined
        }
        className="w-full"
        panelClassName={words}
      >
        {body(text, "px-1.5")}
      </TagShape>
    ) : (
      // Nothing in her ear, so no tag is drawn: a plain plate with her name.
      <span
        data-no-tag
        className={`flex w-full ${
          dressed ? "flex-col overflow-hidden" : "items-center justify-center"
        } text-center ${words} ${
          coat === undefined && !dressed
            ? ""
            : `rounded-density border bg-panel text-ink ${TAG_EDGE}`
        }`}
      >
        {body(text, "px-1.5")}
      </span>
    );
  } else if (named !== "" && named !== mark.number && animal.secondTag === undefined) {
    tag = (
      // Name first, her number small under it, on her tag's own color.
      <TagShape
        size={size}
        swatch={swatchOf(mark.color)}
        className="w-full"
        panelClassName={`${sizes.box} ${pad("px-1.5")} font-bold leading-tight`}
      >
        {body(
          <>
            <span
              data-tag-lead
              className={`[overflow-wrap:anywhere] ${named.length > 8 ? sizes.name : sizes.lead}`}
            >
              {named}
            </span>
            <span className="gf-numeric text-xs font-semibold">{mark.number}</span>
          </>,
          "px-1.5",
        )}
      </TagShape>
    );
  } else if (animal.secondTag === undefined) {
    tag = (
      <TagShape
        size={size}
        swatch={swatchOf(mark.color)}
        className="w-full"
        panelClassName={`${sizes.box} ${numberText(mark.number, sizes)} gf-numeric ${pad("px-2")} font-bold`}
      >
        {body(mark.number, "px-2")}
      </TagShape>
    );
  } else {
    const second = swatchOf(animal.secondTagColor);
    tag = (
      // Two tags in one ear's worth of room: the first on top with the neck,
      // the second underneath in its own color.
      <TagShape
        size={size}
        swatch={swatchOf(mark.color)}
        className="w-full"
        panelClassName={`${sizes.box} ${sizes.number} gf-numeric font-bold`}
        role="img"
        aria-label={`Tags ${mark.number} and ${animal.secondTag}`}
      >
        {named === "" || named === mark.number ? (
          <span className={`flex w-full flex-1 items-center justify-center px-2 ${sizes.half}`}>
            {mark.number}
          </span>
        ) : (
          // Her name leads on the first tag's half, with that tag's number under it.
          <span className="flex w-full flex-1 flex-col items-center justify-center px-1.5 py-0.5 font-sans leading-tight">
            <span
              data-tag-lead
              className={`[overflow-wrap:anywhere] ${named.length > 8 ? sizes.name : sizes.lead}`}
            >
              {named}
            </span>
            <span className="gf-numeric text-xs font-semibold">{mark.number}</span>
          </span>
        )}
        <span
          className={`flex w-full flex-1 items-center justify-center border-t border-black/20 px-2 ${sizes.half} ${
            second === undefined ? "bg-panel text-ink" : ""
          }`}
          style={
            second === undefined ? undefined : { backgroundColor: second.bg, color: second.ink }
          }
        >
          {animal.secondTag}
        </span>
        {dressed ? foot : null}
      </TagShape>
    );
  }

  const tile =
    coat === undefined ? (
      tag
    ) : (
      <span
        data-coat={coat.pattern}
        className="flex w-full rounded-density p-1.5"
        style={coat.style}
      >
        {tag}
      </span>
    );
  return animal.halterColor === undefined ? (
    tile
  ) : (
    <span
      data-show-color={animal.halterColor}
      className={`box-border flex w-full rounded-density ${coat === undefined ? "p-1" : ""}`}
      style={showBorder(animal.halterColor)}
    >
      {tile}
    </span>
  );
}

/**
 * A cow's tag as it hangs in her ear, small enough for a list row: the tag's
 * own shape and color and the number in the farm's numerals, on a square of
 * her coat. One who goes by a name shows its first letter, on a paper tag when
 * there is a tag in her ear and on a plain plate when there is none; an
 * untagged, unnamed one a plain plate with a dash.
 */
export function RowTag({
  animal,
  size = "md",
}: {
  readonly animal: EarTagAnimal;
  readonly size?: "md" | "lg";
}) {
  const mark = cardMark(animal);
  const coat = coatOf(animal);
  const box = size === "lg" ? "h-[4.5rem] min-w-16" : "h-12 min-w-12";
  const text = size === "lg" ? "text-2xl" : "text-base";
  const letter = mark.by === "name" ? mark.name.trim().charAt(0).toUpperCase() : "";

  const tag =
    mark.by === "tag" || hasTag(animal) ? (
      <TagShape
        size={size === "lg" ? "md" : "sm"}
        swatch={mark.by === "tag" ? swatchOf(mark.color) : undefined}
        aria-hidden={mark.by === "tag" ? undefined : true}
        className={`shrink-0 ${box}`}
        panelClassName={`gf-numeric whitespace-nowrap px-1.5 font-bold ${text}`}
      >
        {mark.by === "tag" ? mark.number : letter === "" ? "–" : letter}
      </TagShape>
    ) : (
      <span
        aria-hidden
        data-no-tag
        className={`flex shrink-0 items-center justify-center rounded-density border border-edge bg-raised px-2 font-bold text-ink ${box} ${text}`}
      >
        {letter === "" ? "–" : letter}
      </span>
    );

  const tile =
    coat === undefined ? (
      tag
    ) : (
      <span
        data-coat={coat.pattern}
        className="inline-flex shrink-0 rounded-density p-1"
        style={coat.style}
      >
        {tag}
      </span>
    );
  return animal.halterColor === undefined ? (
    tile
  ) : (
    <span
      data-show-color={animal.halterColor}
      className="inline-flex shrink-0 rounded-density"
      style={showBorder(animal.halterColor)}
    >
      {tile}
    </span>
  );
}
