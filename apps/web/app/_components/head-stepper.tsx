"use client";

import { Minus, Plus } from "@phosphor-icons/react/dist/ssr";

/**
 * How many head, with a minus and a plus (Eli, 2026-12-01): the count an
 * owner says they are bringing, set with a thumb at the trailer rather than
 * typed. The number is announced as it changes.
 */
export function HeadStepper({
  label,
  value,
  onChange,
  min = 0,
  max = 200,
  disabled = false,
}: {
  readonly label: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
  readonly min?: number;
  readonly max?: number;
  readonly disabled?: boolean;
}) {
  const step =
    "flex min-h-target min-w-target items-center justify-center rounded-density border border-edge bg-canvas text-ink hover:bg-panel disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-semibold text-ink">{label}</span>
      <div className="flex items-center gap-2" role="group" aria-label={label}>
        <button
          type="button"
          className={step}
          aria-label={`One fewer: ${label.toLowerCase()}`}
          disabled={disabled || value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
        >
          <Minus aria-hidden weight="bold" />
        </button>
        <output
          aria-live="polite"
          className="min-w-[3ch] text-center font-heading text-2xl font-semibold tabular-nums"
        >
          {value}
        </output>
        <button
          type="button"
          className={step}
          aria-label={`One more: ${label.toLowerCase()}`}
          disabled={disabled || value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
        >
          <Plus aria-hidden weight="bold" />
        </button>
      </div>
    </div>
  );
}
