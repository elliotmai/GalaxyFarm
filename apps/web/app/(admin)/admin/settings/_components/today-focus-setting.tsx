"use client";

import { SEGMENT_TRACK_CLASS, segmentClass } from "@galaxy-farm/ui";

import { type TodayFocus, useTodayFocus } from "@/lib/today-focus";

const CHOICES: readonly { readonly value: TodayFocus; readonly label: string }[] = [
  { value: "farm", label: "Farm first" },
  { value: "both", label: "Both" },
  { value: "business", label: "Business first" },
];

/** What Today leads with, for whoever uses this device. */
export function TodayFocusSetting() {
  const [focus, setFocus] = useTodayFocus();

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-density border border-rule bg-panel px-density py-3">
      <div className="flex flex-col">
        <span id="today-focus-label" className="text-density font-semibold text-ink">
          Today leads with
        </span>
        <span className="text-sm text-muted">
          Chores and feeding, or the breeding group and office board. On this device.
        </span>
      </div>
      <div role="radiogroup" aria-labelledby="today-focus-label" className={SEGMENT_TRACK_CLASS}>
        {CHOICES.map((choice) => {
          const on = focus === choice.value;
          return (
            <button
              key={choice.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setFocus(choice.value)}
              className={segmentClass(on)}
            >
              {choice.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
