import type { ReactNode } from "react";

import { cardMark, type TagColor, type TaggedAnimal } from "@galaxy-farm/core";
import { TAG_EDGE, TAG_SWATCH, coatTone, showBorder } from "@galaxy-farm/ui";

/**
 * An ear tag as it looks on the cow: its number on its color, on her coat.
 *
 * Read across a pen by color first and number second, so the color is the
 * tag's background, not a dot beside it, and her coat is the ground the tag
 * sits on, one color or mixed (decision 80). A cow with two tags shows as one
 * tag split across the middle: the first tag's color and number on top, the
 * second's underneath, so both read at a glance and she is still one button.
 *
 * One who goes by a name and not her tag ("Philly") shows that name on a plain
 * plate where the tag would be. A show calf's tag wears a border in the color
 * she was given (Eli, 2026-12-11).
 */

// The palette lives in the design system now, so the face and the ear tag agree.
export { TAG_SWATCH };

/** Her tags, her coat and the pieces she is called by: `taggedOf` picks them off a whole record. */
export type EarTagAnimal = TaggedAnimal;

/** What the tags say, in words, for a label or a search: "55 / 1204". */
export function tagWords(animal: EarTagAnimal): string {
  const first = animal.tagNumber ?? animal.name ?? "No tag";
  return animal.secondTag === undefined ? first : `${first} / ${animal.secondTag}`;
}

/** Whether a typed search matches either tag, the stand-in name, or `extra`. */
export function matchesTag(animal: EarTagAnimal, query: string, extra = ""): boolean {
  const q = query.trim().toLowerCase();
  if (q === "") return true;
  return [animal.tagNumber, animal.secondTag, animal.name, animal.callName, extra].some(
    (value) => value !== undefined && value.toLowerCase().includes(q),
  );
}

// A name is longer than a number, so it is set smaller and may wrap inside the plate.
const SIZE = {
  md: { box: "min-h-14 min-w-16", number: "text-xl", name: "text-sm", half: "min-h-7 text-lg" },
  lg: { box: "min-h-16 min-w-20", number: "text-2xl", name: "text-base", half: "min-h-8 text-xl" },
} as const;

/**
 * Her coat, when a color is on file. None on file, or words with no color in
 * them ("mottled"), gets no ground: a made-up coat would be a wrong one.
 */
export function coatOf(animal: Pick<EarTagAnimal, "color">) {
  const tone = coatTone(animal.color, "");
  return tone.known ? tone : undefined;
}

function Half({
  text,
  color,
  className,
  plate,
}: {
  text: string;
  color: TagColor | undefined;
  className: string;
  /** On a coat a tag with no color needs a ground of its own to be read. */
  plate: boolean;
}) {
  const swatch = color === undefined ? undefined : TAG_SWATCH[color];
  return (
    <span
      className={`flex w-full items-center justify-center text-center ${
        swatch === undefined && plate ? "bg-panel text-ink" : ""
      } ${className}`}
      style={swatch === undefined ? undefined : { backgroundColor: swatch.bg, color: swatch.ink }}
    >
      {text}
    </span>
  );
}

/**
 * The tag face. Fills the button it sits in; the button owns the border, the
 * selected ring and anything said under the number.
 */
export function EarTag({
  animal,
  size = "md",
}: {
  readonly animal: EarTagAnimal;
  readonly size?: keyof typeof SIZE;
}) {
  const mark = cardMark(animal);
  const sizes = SIZE[size];
  const coat = coatOf(animal);
  const plate = coat !== undefined;
  const round = plate ? `rounded-sm border ${TAG_EDGE}` : "";

  const tag =
    mark.by === "name" ? (
      // No number to go by, or a name picked over it. A tag with a color and
      // no number on file still shows that color.
      <Half
        text={mark.name === "" ? "No tag" : mark.name}
        color={animal.tagNumber === undefined ? animal.tagColor : undefined}
        plate={plate}
        className={`${sizes.box} ${sizes.name} ${round} px-1.5 font-heading [overflow-wrap:anywhere] font-semibold leading-tight`}
      />
    ) : animal.secondTag === undefined ? (
      <Half
        text={mark.number}
        color={mark.color}
        plate={plate}
        className={`${sizes.box} ${sizes.number} ${round} px-3 font-heading font-semibold tabular-nums`}
      />
    ) : (
      <span
        className={`flex w-full flex-col overflow-hidden font-heading font-semibold tabular-nums ${sizes.box} ${sizes.number} ${round}`}
        aria-label={`Tags ${mark.number} and ${animal.secondTag}`}
      >
        <Half
          text={mark.number}
          color={mark.color}
          plate={plate}
          className={`flex-1 px-3 ${sizes.half}`}
        />
        <Half
          text={animal.secondTag}
          color={animal.secondTagColor}
          plate={plate}
          className={`flex-1 border-t border-black/20 px-3 ${sizes.half}`}
        />
      </span>
    );

  const tile =
    coat === undefined ? (
      tag
    ) : (
      <span data-coat={coat.pattern} className="flex w-full p-1.5" style={coat.style}>
        {tag}
      </span>
    );
  return animal.halterColor === undefined ? (
    tile
  ) : (
    <span
      data-show-color={animal.halterColor}
      className="box-border flex w-full"
      style={showBorder(animal.halterColor)}
    >
      {tile}
    </span>
  );
}

/**
 * A cow's tag as it hangs in her ear, small enough for a list row: the tag's
 * own color, the number in the farm's numerals, and the punched hole at the
 * top that makes it read as a tag at a glance rather than one more gray dot,
 * on a square of her coat. One who goes by a name shows its first letter on a
 * plain plate; an untagged, unnamed one a plain outline with a dash.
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
  const shape =
    size === "lg"
      ? "h-[4.5rem] min-w-16 rounded-t-[1.5rem] pb-2.5 text-2xl"
      : "h-12 min-w-12 rounded-t-[1.1rem] pb-1.5 text-base";

  let tag: ReactNode;
  if (mark.by === "tag") {
    const swatch = mark.color === undefined ? undefined : TAG_SWATCH[mark.color];
    tag = (
      <span
        className={`gf-numeric relative flex shrink-0 items-end justify-center whitespace-nowrap rounded-b-md px-2 font-semibold shadow-card ${shape} ${
          swatch === undefined ? "border border-edge bg-raised text-ink" : "border border-black/15"
        }`}
        style={swatch === undefined ? undefined : { backgroundColor: swatch.bg, color: swatch.ink }}
      >
        <span
          aria-hidden
          className="absolute left-1/2 top-1.5 h-2 w-2 -translate-x-1/2 rounded-full border border-black/20 bg-canvas"
        />
        {mark.number}
      </span>
    );
  } else {
    const letter = mark.name.trim().charAt(0).toUpperCase();
    tag = (
      <span
        aria-hidden
        className={`flex shrink-0 items-center justify-center rounded-md border border-edge bg-raised px-2 font-semibold text-ink ${
          size === "lg" ? "h-[4.5rem] min-w-16 text-2xl" : "h-12 min-w-12 text-base"
        }`}
      >
        {letter === "" ? "–" : letter}
      </span>
    );
  }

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
