"use client";

import { Select } from "@galaxy-farm/ui";
import type { HouseDefectCarriers } from "@galaxy-farm/module-cattle";

/**
 * TH, PHA and DS on a cow: free, carrier or unknown, the same three selects the
 * cow form shows (Eli: the house rule is no carriers on our place). Shared by
 * the owner's herd form, so the same three conditions are offered everywhere a
 * cow is added or edited.
 */

export const CARRIER_FIELDS = [
  { defect: "TH", name: "Tibial hemimelia" },
  { defect: "PHA", name: "Pulmonary hypoplasia with anasarca" },
  { defect: "DS", name: "Developmental duplication" },
] as const;

const CONDITION_OPTIONS = [
  { value: "unknown", label: "Unknown" },
  { value: "free", label: "Free" },
  { value: "carrier", label: "Carrier" },
];

const CONDITIONS = ["free", "carrier", "unknown"] as const;

/** The conditions as the browser sent them, with only the three house-rule defects kept. */
export function carriersToSave(
  raw: Readonly<Record<string, string | undefined>>,
): HouseDefectCarriers {
  const out: HouseDefectCarriers = {};
  for (const { defect } of CARRIER_FIELDS) {
    const value = raw[defect];
    if (value === undefined) continue;
    out[defect] = CONDITIONS.find((condition) => condition === value) ?? "unknown";
  }
  return out;
}

export function CarrierFields({
  value,
  onChange,
}: {
  /** The condition shown for each defect; unknown when not given. */
  readonly value: Readonly<Record<string, string | undefined>>;
  readonly onChange: (defect: string, condition: string) => void;
}) {
  return (
    <>
      {CARRIER_FIELDS.map(({ defect, name }) => (
        <Select
          key={defect}
          label={`${defect} (${name})`}
          hint="A hair test says it. Unknown until one is on file."
          value={value[defect] ?? "unknown"}
          options={CONDITION_OPTIONS}
          onChange={(event) => onChange(defect, event.target.value)}
        />
      ))}
    </>
  );
}
