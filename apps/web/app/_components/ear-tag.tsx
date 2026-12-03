import type { Animal, TagColor } from "@galaxy-farm/core";

/**
 * An ear tag as it looks on the cow: its number on its color.
 *
 * Read across a pen by color first and number second, so the color is the
 * tag's background, not a dot beside it. A cow with two tags shows as one
 * tag split across the middle: the first tag's color and number on top, the
 * second's underneath, so both read at a glance and she is still one button.
 */

/** Background and ink per color, each pair at least 4.5:1. */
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
> &
  Partial<Pick<Animal, "callName">>;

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

/**
 * A cow's tag as it hangs in her ear, small enough for a list row: the tag's
 * own color, the number in the farm's numerals, and the punched hole at the
 * top that makes it read as a tag at a glance rather than one more gray dot.
 * Untagged animals get a plain outline with a dash.
 */
export function RowTag({
  animal,
  size = "md",
}: {
  readonly animal: EarTagAnimal;
  readonly size?: "md" | "lg";
}) {
  const swatch = animal.tagColor === undefined ? undefined : TAG_SWATCH[animal.tagColor];
  const text = animal.tagNumber ?? "–";
  return (
    <span
      aria-hidden={animal.tagNumber === undefined ? true : undefined}
      className={`gf-numeric relative flex shrink-0 items-end justify-center whitespace-nowrap rounded-b-md px-2 font-semibold shadow-card ${
        size === "lg"
          ? "h-[4.5rem] min-w-16 rounded-t-[1.5rem] pb-2.5 text-2xl"
          : "h-12 min-w-12 rounded-t-[1.1rem] pb-1.5 text-base"
      } ${
        swatch === undefined ? "border border-edge bg-raised text-ink" : "border border-black/15"
      }`}
      style={swatch === undefined ? undefined : { backgroundColor: swatch.bg, color: swatch.ink }}
    >
      <span
        aria-hidden
        className="absolute left-1/2 top-1.5 h-2 w-2 -translate-x-1/2 rounded-full border border-black/20 bg-canvas"
      />
      {text}
    </span>
  );
}
