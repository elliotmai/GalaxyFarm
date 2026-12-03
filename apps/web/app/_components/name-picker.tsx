"use client";

import { ArrowCounterClockwise, Check } from "@phosphor-icons/react/dist/ssr";

import {
  DEFAULT_NAME_PARTS,
  NAME_PART_LABELS,
  NAME_PARTS,
  type NamedAnimal,
  type NamePart,
  type OwnerNames,
  ownedName,
} from "@galaxy-farm/core";

/**
 * Which of her pieces make a customer's animal's name (Eli, 2026-12-03).
 * By default she goes by her tag color and number; the crew can pick "Philly"
 * (what we call her), "Butch's Longhorn", "Edwin's Green 75" or "Horned
 * Brahman" instead. What she will be called shows above the pieces as they
 * are picked, so nobody has to guess how a pick reads.
 */
export function NamePicker({
  animal,
  owner,
  value,
  onChange,
  legend = "Called in lists and records",
}: {
  /** Her fields as typed so far, so the name shown is the one she will get. */
  readonly animal: NamedAnimal;
  readonly owner: OwnerNames | undefined;
  /** The picked pieces; undefined is the default, her tag. */
  readonly value: readonly NamePart[] | undefined;
  readonly onChange: (value: readonly NamePart[] | undefined) => void;
  readonly legend?: string;
}) {
  const picked = value ?? DEFAULT_NAME_PARTS;
  const said = ownedName({ ...animal, nameParts: value }, owner);
  const usingDefault = value === undefined;
  // Owner pieces only make sense when there is an owner to name.
  const parts = NAME_PARTS.filter(
    (part) =>
      (part !== "ownerFirst" || (owner?.first ?? "") !== "") &&
      (part !== "ownerLast" || (owner?.last ?? "") !== ""),
  );

  function toggle(part: NamePart) {
    const next = picked.includes(part) ? picked.filter((p) => p !== part) : [...picked, part];
    const ordered = NAME_PARTS.filter((p) => next.includes(p));
    const same =
      ordered.length === DEFAULT_NAME_PARTS.length &&
      ordered.every((p, i) => p === DEFAULT_NAME_PARTS[i]);
    onChange(same || ordered.length === 0 ? undefined : ordered);
  }

  return (
    <fieldset className="flex flex-col gap-2 rounded-density border border-edge bg-canvas p-density">
      <legend className="px-1 text-density font-semibold text-ink">{legend}</legend>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-heading text-2xl font-bold text-ink" aria-live="polite">
          {said}
        </p>
        {usingDefault ? (
          <span className="text-sm text-muted">Her tag, the default</span>
        ) : (
          <button
            type="button"
            onClick={() => onChange(undefined)}
            className="inline-flex min-h-target items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-action hover:bg-panel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            <ArrowCounterClockwise aria-hidden weight="bold" />
            Back to her tag
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Pieces of her name">
        {parts.map((part) => {
          const on = picked.includes(part);
          return (
            <button
              key={part}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(part)}
              className={`inline-flex min-h-target items-center gap-1.5 rounded-full border px-3.5 text-density font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action ${
                on ? "border-action bg-action text-action-ink" : "border-edge bg-panel text-ink"
              }`}
            >
              {on ? <Check aria-hidden weight="bold" /> : null}
              {NAME_PART_LABELS[part]}
            </button>
          );
        })}
      </div>
      <p className="text-sm text-muted">
        Pieces she has nothing for are left out. Tag search still finds her by her tag.
      </p>
    </fieldset>
  );
}
