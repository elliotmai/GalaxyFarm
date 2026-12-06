import type { ReactNode } from "react";

import type { TagColor } from "@galaxy-farm/core";

import { readableInk } from "../tokens/contrast.js";

/**
 * An animal's face in a list (redesign: visual 2).
 *
 * The photo when there is one, else her coat color as a tile with her tag in
 * its tag color, else the first letter of her name. A list of animals is read
 * by face before it is read by word, so a row with no face is a row of text.
 *
 * Plain props, no data: the caller resolves the photo URL (the photo lives
 * behind a presigned key, which is not this package's concern) and computes the
 * name with `ownedName` from core, so the rule for how an animal is called
 * stays in one place (decision 71).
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
 * Coat tiles, from the farm's own words for color. `Animal.color` is free text
 * ("red", "black baldie", "light red"), so the first matching word wins and
 * anything unrecognized falls back to a stable tone chosen by hashing her name
 * (so the same animal is the same tile every time, on every device).
 */
const COAT_WORDS: ReadonlyArray<readonly [string, string]> = [
  ["light red", "#C98A6B"],
  ["red", "#8E4A32"],
  ["black", "#2E2A27"],
  ["white", "#E8E2D4"],
  ["gray", "#8B8E92"],
  ["grey", "#8B8E92"],
  ["yellow", "#C9A66B"],
  ["blond", "#D2B27A"],
  ["dun", "#B8A27C"],
  ["brown", "#6B4A33"],
];

const FALLBACK_TONES = ["#7A5C43", "#A07A55", "#5E4B3C", "#B5906A", "#6E6258", "#9C8068"] as const;

/** djb2: small, stable across devices, and good enough to spread names over six tones. */
function hash(text: string): number {
  let value = 5381;
  for (let index = 0; index < text.length; index += 1) {
    value = ((value * 33) ^ text.charCodeAt(index)) >>> 0;
  }
  return value;
}

/** The tile's ground and the ink that reads on it. */
export function coatTone(coat: string | undefined, name: string): { bg: string; ink: string } {
  const word = coat?.trim().toLowerCase() ?? "";
  const known = COAT_WORDS.find(([key]) => word.includes(key));
  const bg =
    known?.[1] ?? FALLBACK_TONES[hash(name.trim().toLowerCase() || "?") % FALLBACK_TONES.length]!;
  return { bg, ink: readableInk(bg, ["#FFFCF6", "#1F1A14"]) };
}

export interface AnimalFaceTag {
  readonly number: string;
  readonly color?: TagColor | undefined;
}

export interface AnimalFaceProps {
  /** Her name as the farm says it (`ownedName`). Alt text, and the initial when there is no tag. */
  readonly name: string;
  /** A resolved photo URL. Omit for the coat tile. */
  readonly photoUrl?: string | undefined;
  /** `Animal.color`, the farm's words for her coat. */
  readonly coat?: string | undefined;
  /** Her ear tag, when she has one. A tag replaces the initial. */
  readonly tag?: AnimalFaceTag | undefined;
  readonly size?: AnimalFaceSize;
}

export function AnimalFace({ name, photoUrl, coat, tag, size = "md" }: AnimalFaceProps) {
  const px = FACE_PX[size];
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  const tone = coatTone(coat, name);
  const swatch = tag?.color === undefined ? undefined : TAG_SWATCH[tag.color];
  // Smaller text in a small face: a pill that overflows the tile is worse than
  // a smaller number.
  const pillText = size === "sm" ? "text-[10px]" : size === "md" ? "text-xs" : "text-sm";

  return (
    <span
      role="img"
      aria-label={name}
      className="relative inline-block shrink-0 overflow-hidden rounded-density bg-raised align-middle"
      style={{ width: px, height: px }}
    >
      {photoUrl === undefined ? (
        <span
          aria-hidden
          className="flex h-full w-full items-center justify-center font-semibold"
          style={{ backgroundColor: tone.bg, color: tone.ink, fontSize: px * 0.4 }}
        >
          {tag === undefined ? initial : null}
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
          className="h-full w-full object-cover"
        />
      )}
      {tag === undefined ? null : (
        <span
          className={`gf-numeric absolute bottom-0.5 left-1/2 max-w-[92%] -translate-x-1/2 truncate rounded-full px-1.5 font-semibold leading-tight ${swatch === undefined ? "border border-edge bg-panel text-ink" : ""} ${pillText}`}
          style={
            swatch === undefined ? undefined : { backgroundColor: swatch.bg, color: swatch.ink }
          }
        >
          {tag.number}
        </span>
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
