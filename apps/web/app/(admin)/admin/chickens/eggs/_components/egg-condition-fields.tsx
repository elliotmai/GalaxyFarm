"use client";

import { TextInput } from "@galaxy-farm/ui";

/**
 * How the eggs came in (POULTRY-R2).
 *
 * Of the count, how many were cracked and how many dirty. Both are optional
 * and neither changes the count: the hens laid that many either way. A cracked
 * egg stays out of the basket and the kitchen; a dirty one is washed and still
 * counts (the owner's rule). One egg can be both, so the two are not added up.
 */

export interface EggCondition {
  readonly cracked: string;
  readonly dirty: string;
}

export const NO_CONDITION: EggCondition = { cracked: "", dirty: "" };

/** A typed count as the record keeps it. Blank and zero both mean none. */
export function conditionCount(value: string): number | undefined {
  if (value.trim() === "") return undefined;
  const count = Number(value);
  // Not a whole number goes through as typed, so the form says what is wrong.
  return count === 0 ? undefined : count;
}

export function conditionOf(log: {
  readonly cracked?: number | undefined;
  readonly dirty?: number | undefined;
}): EggCondition {
  return {
    cracked: log.cracked === undefined ? "" : String(log.cracked),
    dirty: log.dirty === undefined ? "" : String(log.dirty),
  };
}

/** "2 cracked, 3 dirty", or nothing when neither was noted. */
export function describeCondition(log: {
  readonly cracked?: number | undefined;
  readonly dirty?: number | undefined;
}): string | undefined {
  const parts = [
    (log.cracked ?? 0) > 0 ? `${log.cracked} cracked` : undefined,
    (log.dirty ?? 0) > 0 ? `${log.dirty} dirty` : undefined,
  ].filter((part) => part !== undefined);
  return parts.length === 0 ? undefined : parts.join(", ");
}

export function EggConditionFields({
  value,
  total,
  errors,
  onChange,
}: {
  readonly value: EggCondition;
  /** The count they are part of, so the browser can say when one is too many. */
  readonly total: number;
  readonly errors?: Readonly<Record<string, string>> | undefined;
  readonly onChange: (next: EggCondition) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-density">
      <TextInput
        label="Cracked"
        type="number"
        inputMode="numeric"
        min={0}
        max={total}
        step={1}
        numeric
        hint="Left out of the basket."
        value={value.cracked}
        error={errors?.["cracked"]}
        onChange={(event) => onChange({ ...value, cracked: event.target.value })}
      />
      <TextInput
        label="Dirty"
        type="number"
        inputMode="numeric"
        min={0}
        max={total}
        step={1}
        numeric
        hint="Washed, so they count."
        value={value.dirty}
        error={errors?.["dirty"]}
        onChange={(event) => onChange({ ...value, dirty: event.target.value })}
      />
    </div>
  );
}
