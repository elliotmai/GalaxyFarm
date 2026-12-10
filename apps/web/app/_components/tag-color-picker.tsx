"use client";
import { Check } from "@phosphor-icons/react/dist/ssr";

import { TAG_COLORS, TAG_COLOR_LABELS, type TagColor } from "@galaxy-farm/core";

import { TAG_SWATCH } from "./ear-tag";

/**
 * The tag's color, picked by tapping the color itself. Each swatch is
 * named, and the picked one gets a heavy border and a check, so the choice
 * reads without telling colors apart.
 */
export function TagColorPicker({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: TagColor | undefined;
  readonly onChange: (value: TagColor | undefined) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-density font-semibold text-ink">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {TAG_COLORS.map((color) => {
          const on = value === color;
          const swatch = TAG_SWATCH[color];
          return (
            <button
              key={color}
              type="button"
              aria-pressed={on}
              title={TAG_COLOR_LABELS[color]}
              onClick={() => onChange(on ? undefined : color)}
              className={[
                "flex h-11 w-11 items-center justify-center rounded-density text-lg font-bold",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action",
                on ? "border-[3px] border-ink" : "border border-black/25",
              ].join(" ")}
              style={{ backgroundColor: swatch.bg, color: swatch.ink }}
            >
              <span className="sr-only">{TAG_COLOR_LABELS[color]}</span>
              {on ? <Check aria-hidden size={18} weight="bold" /> : null}
            </button>
          );
        })}
      </div>
      <p className="text-sm text-muted">
        {value === undefined ? "No color picked." : `${TAG_COLOR_LABELS[value]} tag.`}
      </p>
    </fieldset>
  );
}
