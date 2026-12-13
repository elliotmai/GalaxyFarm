import type { Unit } from "@galaxy-farm/core";

/** What a dose is measured in when it does not come out of a counted bottle. */
export const DOSE_UNITS: readonly { readonly value: Unit; readonly label: string }[] = [
  { value: "ml", label: "mL" },
  { value: "cc", label: "cc" },
  { value: "each", label: "tablet or bolus" },
  { value: "oz", label: "oz" },
  { value: "lb", label: "lb" },
];
