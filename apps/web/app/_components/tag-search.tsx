"use client";

import { TextInput } from "@galaxy-farm/ui";

/**
 * The search box over a list of tags. Shown once a list is long enough to
 * hunt through, and it matches either tag, a stand-in name, or the owner.
 */
export function TagSearch({
  value,
  onChange,
  count,
  shown,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly count: number;
  readonly shown: number;
}) {
  return (
    <div className="flex flex-col gap-1">
      <TextInput
        label="Find a tag"
        type="search"
        inputMode="search"
        placeholder="Number or owner"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {value.trim() === "" ? null : (
        <p className="text-sm text-muted" aria-live="polite">
          {shown === 0 ? "No tag matches that." : `Showing ${shown} of ${count}.`}{" "}
          <button
            type="button"
            className="font-semibold text-action underline underline-offset-2"
            onClick={() => onChange("")}
          >
            Show all
          </button>
        </p>
      )}
    </div>
  );
}

/** Lists shorter than this are read at a glance, no search needed. */
export const SEARCH_FROM = 8;
