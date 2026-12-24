import type { ReactNode } from "react";

import { cardMark, type CollarColor, type MarkedAnimal, type TagColor } from "@galaxy-farm/core";

import { readableInk, relativeLuminance } from "../tokens/contrast.js";
import { TagShape } from "./tag-shape.js";

/**
 * An animal's face in a list (redesign: visual 2).
 *
 * The photo when there is one, else her coat as a tile, one color or mixed,
 * with her ear tag in its tag color when she goes by her tag, or the first
 * letter of her name when she goes by a name (decision 80). A list of animals
 * is read by face before it is read by word, so a row with no face is a row of
 * text.
 *
 * Plain props, no data: the caller resolves the photo URL (the photo lives
 * behind a presigned key, which is not this package's concern) and computes the
 * name with `ownedName` from core, so the rule for how an animal is called
 * stays in one place (decision 71). `faceOf` builds the rest off her record.
 */

export type AnimalFaceSize = "sm" | "md" | "lg";

/** Pixels per size. Explicit width and height so the space is reserved before a photo lands. */
export const FACE_PX: Readonly<Record<AnimalFaceSize, number>> = { sm: 40, md: 56, lg: 88 };

/**
 * Background and ink per tag color, each pair at least 4.5:1. Moved here from
 * the app (`ear-tag.tsx` re-exports it) so the face and the ear tag agree on
 * what a yellow tag looks like.
 */
export const TAG_SWATCH: Readonly<Record<TagColor, { readonly bg: string; readonly ink: string }>> =
  {
    yellow: { bg: "#F2C230", ink: "#1E1A0E" },
    white: { bg: "#FAF8F2", ink: "#1E1A0E" },
    orange: { bg: "#EE8A3C", ink: "#1E1A0E" },
    red: { bg: "#B8322A", ink: "#FFFFFF" },
    pink: { bg: "#EFA3C2", ink: "#1E1A0E" },
    purple: { bg: "#6A4598", ink: "#FFFFFF" },
    blue: { bg: "#2A5FA8", ink: "#FFFFFF" },
    green: { bg: "#2C7A3D", ink: "#FFFFFF" },
    black: { bg: "#1F1E1C", ink: "#FFFFFF" },
  };

/**
 * A tag's edge on a coat: a dark line inside a light one, so a tag the color
 * of the coat under it, light or dark, still has an outline.
 */
/** A dog's collar: the tag colors, and brown for leather. */
export const COLLAR_SWATCH: Readonly<
  Record<CollarColor, { readonly bg: string; readonly ink: string }>
> = { ...TAG_SWATCH, brown: { bg: "#7A4E2D", ink: "#FFFFFF" } };

export const TAG_EDGE = "border-black/20 shadow-[0_0_0_1px_rgb(255_255_255/0.35)]";

/**
 * The farm's own words for a coat color. `Animal.color` is free text ("red",
 * "black baldie", "red and white", "blue roan"), so every color word in it is
 * found, in the order it was written. A word matches from its start, so
 * "reddish" and "blonde" count. The two-word shades come first, or "light red"
 * would be read as "red".
 */
const COAT_WORDS: ReadonlyArray<readonly [string, string]> = [
  ["light red", "#C98A6B"],
  ["dark red", "#6B2E22"],
  ["red", "#8E4A32"],
  ["black", "#2E2A27"],
  ["white", "#E8E2D4"],
  ["gray", "#8B8E92"],
  ["grey", "#8B8E92"],
  ["silver", "#A9ACAF"],
  ["smok", "#8F877E"],
  ["charcoal", "#4A4744"],
  ["yellow", "#C9A66B"],
  ["gold", "#C39A4E"],
  ["buckskin", "#C2A26E"],
  ["fawn", "#C9AD86"],
  ["orange", "#C27236"],
  ["bay", "#7B4328"],
  ["liver", "#5A3626"],
  ["blond", "#D2B27A"],
  ["cream", "#E3D6B8"],
  ["tan", "#BF9E73"],
  ["dun", "#B8A27C"],
  ["chocolate", "#553726"],
  ["brown", "#6B4A33"],
  // Pets' words (Eli, 2026-12-16: pets need colors).
  ["ginger", "#C27236"],
  ["apricot", "#D9A06B"],
  ["sable", "#6E5137"],
  // A seal point cat: the near-black brown of a seal.
  ["seal", "#3B2C26"],
  // A blue roan's blue: black hair through white, not a tag's blue.
  ["blue", "#66727F"],
];

const WHITE = "#E8E2D4";
const BLACK = "#2E2A27";
const CREAM_POINT = "#EADFC8";
const SEAL = "#3B2C26";
const RED = "#8E4A32";
const BRINDLE_BROWN = "#7A5A3C";
// Hair of the other shade through a coat: light through a dark one, dark through a light one.
const LIGHT_HAIR = "rgba(250, 247, 240, 0.55)";
const DARK_HAIR = "rgba(30, 24, 20, 0.55)";

const FALLBACK_TONES = ["#7A5C43", "#A67F59", "#5E4B3C", "#B5906A", "#6E6258", "#9C8068"] as const;

/** djb2: small, stable across devices, and good enough to spread names over six tones. */
function hash(text: string): number {
  let value = 5381;
  for (let index = 0; index < text.length; index += 1) {
    value = ((value * 33) ^ text.charCodeAt(index)) >>> 0;
  }
  return value;
}

/**
 * Every color word in the coat, in the order written; a repeat said twice
 * running counts once. "Reddish brown" is a brown, not red and brown: a shade
 * word ("reddish", "greyish") colors the tile only when it is all there is.
 */
function coatColors(words: string): string[] {
  let rest = words;
  const found: Array<readonly [number, string]> = [];
  const shades: Array<readonly [number, string]> = [];
  for (const [word, hex] of COAT_WORDS) {
    rest = rest.replace(
      new RegExp(`\\b${word}(d?ish)?`, "g"),
      (match: string, shade: string | undefined, at: number) => {
        (shade === undefined ? found : shades).push([at, hex]);
        // Blanked, so "light red" is not found again as "red".
        return " ".repeat(match.length);
      },
    );
  }
  return (found.length > 0 ? found : shades)
    .sort((left, right) => left[0] - right[0])
    .map(([, hex]) => hex)
    .filter((hex, index, all) => hex !== all[index - 1]);
}

/**
 * How a coat is drawn. `solid` is one color. `two` is a second color across a
 * corner ("red and white"). `face` is a white face on a colored body ("black
 * baldie", "red, white face"). `roan` is white hair through the coat, `brindle`
 * dark stripes over it, `spots` patches of a second color, `points` a cream body with dark ears and feet (a seal or blue point cat).
 */
export type CoatPattern = "solid" | "two" | "face" | "roan" | "brindle" | "spots" | "points";

/** What to spread into a `style`: the ground color, and the marks over it when the coat is mixed. */
export interface CoatStyle {
  readonly backgroundColor: string;
  readonly backgroundImage?: string;
  readonly backgroundSize?: string;
  readonly backgroundPosition?: string;
}

export interface CoatTone {
  /** The coat's main color: the tile's ground, and what the ink is measured against. */
  readonly bg: string;
  /**
   * Reads at 4.5:1 or better on `bg`. Corner and edge marks keep clear of the
   * middle, where the letter sits; hair through the whole coat (roan, brindle)
   * does not, so the face sets its letter on a clear patch of the ground.
   */
  readonly ink: string;
  readonly pattern: CoatPattern;
  /** The color the marks are drawn in: the white of a face, the patches, the hair through a roan. */
  readonly second: string;
  /**
   * False when the ground was made up: no coat on file, or no color word in
   * it. A face still needs a tile; a tag tile draws no coat it does not know.
   */
  readonly known: boolean;
  readonly style: CoatStyle;
}

const patch = (color: string, at: string, size: string) =>
  `radial-gradient(ellipse ${size} at ${at}, ${color} 0 97%, transparent 100%)`;

/** The marks over the ground, as hard-edged layers: a coat has patches, not a fade. */
function coatMarks(pattern: CoatPattern, second: string): Omit<CoatStyle, "backgroundColor"> {
  switch (pattern) {
    case "solid":
      return {};
    case "two":
      // The far corner, so the middle of the tile stays the main color.
      return { backgroundImage: `linear-gradient(135deg, transparent 0 66%, ${second} 66% 100%)` };
    case "face":
      // A blaze down from the top edge.
      return { backgroundImage: patch(second, "50% 0%", "30% 34%") };
    case "spots":
      return {
        backgroundImage: [
          patch(second, "84% 16%", "30% 26%"),
          patch(second, "12% 86%", "28% 24%"),
        ].join(", "),
      };
    case "points":
      // Ears at the top, inside the round tile, feet at the bottom, the middle left cream for the letter.
      return {
        backgroundImage: [
          patch(second, "20% 4%", "24% 26%"),
          patch(second, "80% 4%", "24% 26%"),
          patch(second, "24% 98%", "22% 22%"),
          patch(second, "76% 98%", "22% 22%"),
        ].join(", "),
      };
    case "brindle":
      return {
        backgroundImage: `repeating-linear-gradient(105deg, ${second} 0 2px, transparent 2px 7px)`,
      };
    case "roan": {
      const fleck = `radial-gradient(circle, ${second} 0 1px, transparent 1.4px)`;
      return {
        backgroundImage: `${fleck}, ${fleck}`,
        backgroundSize: "5px 5px, 5px 5px",
        backgroundPosition: "0 0, 2.5px 2.5px",
      };
    }
  }
}

/**
 * The tile's ground, the marks over it, and the ink that reads on it.
 *
 * A coat with no color word in it falls back to a stable tone chosen by
 * hashing her name, so the same animal is the same tile every time, on every
 * device.
 */
export function coatTone(coat: string | undefined, name: string): CoatTone {
  const words = coat?.trim().toLowerCase() ?? "";
  const colors = coatColors(words);
  const fallback = FALLBACK_TONES[hash(name.trim().toLowerCase() || "?") % FALLBACK_TONES.length]!;

  let pattern: CoatPattern = "solid";
  let bg = colors[0] ?? fallback;
  let second = colors[1] ?? WHITE;

  if (/\bpoint|\bseal/.test(words)) {
    // A pointed cat: cream body, dark face, ears, feet and tail. "Seal point" is
    // near-black brown, "blue point" gray, "chocolate point" brown; bare "seal" or
    // "point" means seal.
    pattern = "points";
    bg = CREAM_POINT;
    second = colors[0] ?? SEAL;
  } else if (/calico|tortie|tortoise/.test(words)) {
    // A calico is white with orange and black patches; a tortie is black with orange.
    pattern = "spots";
    const calico = /calico/.test(words);
    bg = colors[0] ?? (calico ? WHITE : BLACK);
    second = colors[1] ?? "#C27236";
  } else if (/tuxedo/.test(words)) {
    // Black with a white chest and face.
    pattern = "face";
    bg = colors.find((color) => color !== WHITE) ?? BLACK;
    second = WHITE;
  } else if (/merle/.test(words)) {
    // Patches of dark over a lighter coat, drawn as flecks like a roan.
    pattern = "roan";
    bg = colors[0] ?? "#8B8E92";
    second = DARK_HAIR;
  } else if (/spot|speck|paint|pie[bd]|pinto|patch/.test(words)) {
    pattern = "spots";
    // White patches on a white coat would not show.
    if (colors[1] === undefined && bg === WHITE) second = BLACK;
  } else if (/roan/.test(words)) {
    pattern = "roan";
    // A roan with no color said is a red roan.
    bg = colors[0] ?? RED;
    // White hair would not show through a white or cream coat.
    second = relativeLuminance(bg) > 0.5 ? DARK_HAIR : LIGHT_HAIR;
  } else if (/brindle|tabby|tiger/.test(words)) {
    // A tabby's stripes are drawn as a brindle's.
    pattern = "brindle";
    bg = colors[0] ?? BRINDLE_BROWN;
    // Dark stripes would not show on a black coat.
    second = relativeLuminance(bg) < 0.06 ? LIGHT_HAIR : DARK_HAIR;
  } else if (/\bbald|white[- ]?fac|brockle|blaze/.test(words)) {
    pattern = "face";
    // "Red, white face": the body is the color that is not the face.
    bg = colors.find((color) => color !== WHITE) ?? fallback;
    second = WHITE;
  } else if (colors.length > 1) {
    pattern = "two";
  }

  return {
    bg,
    ink: readableInk(bg, ["#FFFCF6", "#1F1A14"]),
    pattern,
    second,
    // A roan or a brindle with no color said has its usual one; a white face
    // or spots with no body color said has only the made-up tone.
    known: bg !== fallback,
    style: { backgroundColor: bg, ...coatMarks(pattern, second) },
  };
}

export interface AnimalFaceTag {
  readonly number: string;
  readonly color?: TagColor | undefined;
}

export interface AnimalFaceProps {
  /** Her name as the farm says it (`ownedName`). Alt text, and the initial when nothing else is given. */
  readonly name: string;
  /** A resolved photo URL. Omit for the coat tile. */
  readonly photoUrl?: string | undefined;
  /** `Animal.color`, the farm's words for her coat. */
  readonly coat?: string | undefined;
  /** Her ear tag, when she goes by it. A tag replaces the initial. */
  readonly tag?: AnimalFaceTag | undefined;
  /**
   * The name she goes by, when that is not her tag. Its first letter marks the
   * tile: a customer's list name starts with her owner's, which is not hers.
   */
  readonly goesBy?: string | undefined;
  /**
   * The color a show calf was given (`Animal.halterColor`, a hex): drawn as a
   * border around her face, so she is picked out by it in any list (Eli,
   * 2026-12-11).
   */
  readonly showColor?: string | undefined;
  /** A dog's collar, drawn as a band across the foot of his face. */
  readonly collar?: CollarColor | undefined;
  /** True where her name is written beside the face, so a screen reader does not read it twice. */
  readonly decorative?: boolean | undefined;
  readonly size?: AnimalFaceSize;
}

/** What a face needs of an animal: how she looks and how she is called. */
export type FaceAnimal = MarkedAnimal & {
  readonly collarColor?: CollarColor | undefined;
};

/**
 * Her face off her own record: her coat, and her ear tag or her name by how
 * she is called (`cardMark`, decision 80). `name` is the list name the caller
 * already has from `ownedName`. One place, so every list draws her the same.
 */
export function faceOf(animal: FaceAnimal | undefined, name: string): AnimalFaceProps {
  // A record whose animal is gone is not an animal called "Unknown": no letter of it.
  if (animal === undefined) return { name, goesBy: "?", decorative: true };
  const mark = cardMark(animal);
  return {
    name,
    coat: animal.color,
    // Every list writes her name beside her face.
    decorative: true,
    ...(animal.halterColor === undefined ? {} : { showColor: animal.halterColor }),
    ...(animal.collarColor === undefined ? {} : { collar: animal.collarColor }),
    ...(mark.by === "tag"
      ? { tag: { number: mark.number, color: mark.color } }
      : mark.name === ""
        ? {}
        : { goesBy: mark.name }),
  };
}

/** A show calf's border: her color, with a thin dark line outside it so a white one still shows. */
export function showBorder(color: string | undefined) {
  return color === undefined
    ? undefined
    : ({ border: `3px solid ${color}`, outline: "1px solid rgb(0 0 0 / 0.3)" } as const);
}

export function AnimalFace({
  name,
  photoUrl,
  coat,
  tag,
  goesBy,
  showColor,
  collar,
  decorative,
  size = "md",
}: AnimalFaceProps) {
  const px = FACE_PX[size];
  const initial = (goesBy ?? name).trim().charAt(0).toUpperCase() || "?";
  const tone = coatTone(coat, name);
  const swatch = tag?.color === undefined ? undefined : TAG_SWATCH[tag.color];
  // Never under 12px (audit C5). A number too long for the small face hangs a
  // few pixels past its edges instead of shrinking: the whole number is the
  // point, and a row has room beside the face.
  const pillText =
    size === "sm" ? "px-1 text-xs" : size === "md" ? "px-1.5 text-xs" : "px-1.5 text-sm";
  const hangs = size === "sm" && tag !== undefined && tag.number.length > 4;
  const haired = tone.pattern === "roan" || tone.pattern === "brindle";

  return (
    <span
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : name}
      aria-hidden={decorative || undefined}
      data-face
      data-show-color={showColor}
      className={`relative box-border inline-block shrink-0 rounded-density bg-raised align-middle ${
        hangs ? "" : "overflow-hidden"
      }`}
      style={{ width: px, height: px, ...showBorder(showColor) }}
    >
      {photoUrl === undefined ? (
        <span
          aria-hidden
          data-coat={tone.pattern}
          className="flex h-full w-full items-center justify-center rounded-[inherit] font-semibold"
          style={{ ...tone.style, color: tone.ink, fontSize: px * 0.4 }}
        >
          {tag !== undefined ? null : haired ? (
            <span
              className="rounded-sm px-[0.2em] leading-tight"
              style={{ backgroundColor: tone.bg }}
            >
              {initial}
            </span>
          ) : (
            initial
          )}
        </span>
      ) : (
        // Lazy and sized: the browser reserves the square before the photo
        // arrives, so a list of faces does not jump as they load.
        <img
          src={photoUrl}
          alt=""
          width={px}
          height={px}
          loading="lazy"
          decoding="async"
          className="h-full w-full rounded-[inherit] object-cover"
        />
      )}
      {collar === undefined ? null : (
        // His collar: a band across the foot of the face, edged so a white one shows.
        <span
          aria-hidden
          data-collar={collar}
          className="absolute inset-x-0 bottom-[14%] h-[14%] border-y border-black/30"
          style={{ backgroundColor: COLLAR_SWATCH[collar].bg }}
        />
      )}
      {tag === undefined ? null : (
        // Her tag, in its own shape and color, hanging at the foot of her face.
        <TagShape
          size="xs"
          swatch={swatch}
          className={`absolute bottom-0.5 ${
            hangs ? "left-1/2 w-max -translate-x-1/2" : "inset-x-0 mx-auto w-fit max-w-full"
          }`}
          panelClassName={`gf-numeric font-bold leading-tight ${
            hangs ? "px-0.5 text-xs tracking-tight" : pillText
          }`}
        >
          <span className="block max-w-full truncate">{tag.number}</span>
        </TagShape>
      )}
    </span>
  );
}

export interface AnimalRowProps {
  readonly face: AnimalFaceProps;
  /** The name the farm uses for her: `ownedName(animal, owner)`. Always the line that leads. */
  readonly title: ReactNode;
  /**
   * A customer's owner, shown under the name (Eli, 2026-12-03: customer cattle
   * show the owner, and especially ZNT cattle). Leave it out for our own cattle,
   * who are known by their name and need no owner line.
   */
  readonly owner?: string | undefined;
  /** Anything else for the second line: a pen, a weight, a breed. */
  readonly sub?: ReactNode;
  /** A status chip, or a count. */
  readonly chip?: ReactNode;
  /** One button, at the end of the row. */
  readonly action?: ReactNode;
  /** Which face size to draw; defaults to the face's own. */
  readonly size?: AnimalFaceSize;
}

/**
 * One animal in a list: face, name, a second line, an optional chip and one
 * optional action.
 *
 * No species icon. A list where every animal is a cow does not need to say
 * "cow" beside each one (Eli); a mixed list says it through the chip or the
 * sub line. The row never fetches anything.
 */
export function AnimalRow({ face, title, owner, sub, chip, action, size }: AnimalRowProps) {
  const faceSize = size ?? face.size;
  const hasOwner = owner !== undefined && owner !== "";

  return (
    <div className="flex min-w-0 items-center gap-3">
      <AnimalFace {...face} size={faceSize} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="truncate text-density font-semibold text-ink">{title}</div>
        {!hasOwner && (sub === undefined || sub === null || sub === "") ? null : (
          <div className="flex min-w-0 items-baseline gap-2 text-sm text-muted">
            {hasOwner ? (
              <span data-owner className="min-w-0 truncate">
                {owner}
              </span>
            ) : null}
            {hasOwner && sub !== undefined && sub !== null && sub !== "" ? (
              <span aria-hidden className="shrink-0">
                ·
              </span>
            ) : null}
            {sub === undefined || sub === null || sub === "" ? null : (
              <span className="min-w-0 truncate">{sub}</span>
            )}
          </div>
        )}
        {chip === undefined ? null : <div className="mt-1 flex flex-wrap gap-1.5">{chip}</div>}
      </div>
      {action === undefined ? null : (
        <div className="flex shrink-0 items-center gap-2">{action}</div>
      )}
    </div>
  );
}
