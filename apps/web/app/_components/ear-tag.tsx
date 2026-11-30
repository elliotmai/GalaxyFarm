import type { Animal, TagColor } from "@galaxy-farm/core";

/**
 * An ear tag as it looks on the cow: its number on its colour.
 *
 * Read across a pen by colour first and number second, so the colour is the
 * tag's background, not a dot beside it. A cow with two tags shows as one
 * tag split across the middle: the first tag's colour and number on top, the
 * second's underneath, so both read at a glance and she is still one button.
 */

/** Background and ink per colour, each pair at least 4.5:1. */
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

export type EarTagAnimal = Pick<
  Animal,
  "tagNumber" | "tagColor" | "secondTag" | "secondTagColor" | "name"
>;

/** What the tags say, in words, for a label or a search: "55 / 1204". */
export function tagWords(animal: EarTagAnimal): string {
  const first = animal.tagNumber ?? animal.name ?? "No tag";
  return animal.secondTag === undefined ? first : `${first} / ${animal.secondTag}`;
}

/** Whether a typed search matches either tag, the stand-in name, or `extra`. */
export function matchesTag(animal: EarTagAnimal, query: string, extra = ""): boolean {
  const q = query.trim().toLowerCase();
  if (q === "") return true;
  return [animal.tagNumber, animal.secondTag, animal.name, extra].some(
    (value) => value !== undefined && value.toLowerCase().includes(q),
  );
}

const SIZE = {
  md: { box: "min-h-14 min-w-16 text-xl", half: "min-h-7 text-lg" },
  lg: { box: "min-h-16 min-w-20 text-2xl", half: "min-h-8 text-xl" },
} as const;

function Half({
  text,
  color,
  className,
}: {
  text: string;
  color: TagColor | undefined;
  className: string;
}) {
  const swatch = color === undefined ? undefined : TAG_SWATCH[color];
  return (
    <span
      className={`flex w-full items-center justify-center px-3 ${className}`}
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
  const first = animal.tagNumber ?? animal.name ?? "No tag";
  const sizes = SIZE[size];
  if (animal.secondTag === undefined) {
    return (
      <Half
        text={first}
        color={animal.tagColor}
        className={`${sizes.box} font-heading font-semibold tabular-nums`}
      />
    );
  }
  return (
    <span
      className={`flex flex-col overflow-hidden font-heading font-semibold tabular-nums ${sizes.box}`}
      aria-label={`Tags ${first} and ${animal.secondTag}`}
    >
      <Half text={first} color={animal.tagColor} className={`flex-1 ${sizes.half}`} />
      <Half
        text={animal.secondTag}
        color={animal.secondTagColor}
        className={`flex-1 border-t border-black/20 ${sizes.half}`}
      />
    </span>
  );
}
