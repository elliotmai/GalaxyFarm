"use client";
import { Check } from "@phosphor-icons/react/dist/ssr";

import {
  COLLAR_COLORS,
  COLLAR_COLOR_LABELS,
  TAG_COLORS,
  TAG_COLOR_LABELS,
  type CollarColor,
  type TagColor,
} from "@galaxy-farm/core";
import { COLLAR_SWATCH } from "@galaxy-farm/ui";

import { TAG_SWATCH } from "./ear-tag";

type Swatch = { readonly bg: string; readonly ink: string };

/**
 * A color picked by tapping the color itself: a tag's, or a dog's collar.
 * Each swatch is named, and the picked one gets a heavy border and a check,
 * so the choice reads without telling colors apart.
 */
function ColorPicker<T extends string>({
  label,
  value,
  onChange,
  colors,
  labels,
  swatches,
  noun,
  none,
}: {
  readonly label: string;
  readonly value: T | undefined;
  readonly onChange: (value: T | undefined) => void;
  readonly colors: readonly T[];
  readonly labels: Readonly<Record<T, string>>;
  readonly swatches: Readonly<Record<T, Swatch>>;
  /** What the line under the swatches calls it: "Red tag.", "Red collar." */
  readonly noun: string;
  /** The same line when nothing is picked. */
  readonly none: string;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-density font-semibold text-ink">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {colors.map((color) => {
          const on = value === color;
          const swatch = swatches[color];
          return (
            <button
              key={color}
              type="button"
              aria-pressed={on}
              title={labels[color]}
              onClick={() => onChange(on ? undefined : color)}
              className={[
                "flex h-11 w-11 items-center justify-center rounded-density text-lg font-bold",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action",
                on ? "border-[3px] border-ink" : "border border-black/25",
              ].join(" ")}
              style={{ backgroundColor: swatch.bg, color: swatch.ink }}
            >
              <span className="sr-only">{labels[color]}</span>
              {on ? <Check aria-hidden size={18} weight="bold" /> : null}
            </button>
          );
        })}
      </div>
      <p className="text-sm text-muted">
        {value === undefined ? none : `${labels[value]} ${noun}.`}
      </p>
    </fieldset>
  );
}

export function TagColorPicker(props: {
  readonly label: string;
  readonly value: TagColor | undefined;
  readonly onChange: (value: TagColor | undefined) => void;
}) {
  return (
    <ColorPicker
      {...props}
      colors={TAG_COLORS}
      labels={TAG_COLOR_LABELS}
      swatches={TAG_SWATCH}
      noun="tag"
      none="No color picked."
    />
  );
}

/** A dog's collar (Eli, 2026-12-16): the tag colors and brown. Tapping the picked one clears it. */
export function CollarColorPicker(props: {
  readonly label: string;
  readonly value: CollarColor | undefined;
  readonly onChange: (value: CollarColor | undefined) => void;
}) {
  return (
    <ColorPicker
      {...props}
      colors={COLLAR_COLORS}
      labels={COLLAR_COLOR_LABELS}
      swatches={COLLAR_SWATCH}
      noun="collar"
      none="No collar."
    />
  );
}
