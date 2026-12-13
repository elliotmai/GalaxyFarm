import type { Animal } from "@galaxy-farm/core";
import {
  adjusted205DayWeight,
  calfIdsOf,
  damAgeAtCalving,
  type Adjusted205,
  type CalvingRecord,
  type CattleProfile,
  type WeightRecord,
} from "@galaxy-farm/module-cattle";

/**
 * A calf's adjusted 205-day weight from what the device holds (CATTLE-R10): her
 * dam from her profile, or from the calving that produced her, and the dam's
 * age on the day she was born.
 */
export function adjustedWeightOf(
  calf: Pick<Animal, "id" | "sex" | "dob">,
  birth: Pick<WeightRecord, "date" | "weightLb">,
  weaning: Pick<WeightRecord, "date" | "weightLb">,
  records: {
    readonly animals: readonly Animal[];
    readonly profiles: readonly CattleProfile[];
    readonly calvings: readonly CalvingRecord[];
  },
): Adjusted205 {
  const profile = records.profiles.find((entry) => entry.animalId === calf.id);
  const damId =
    profile?.dam?.kind === "animal"
      ? profile.dam.id
      : records.calvings.find((calving) => calfIdsOf(calving).includes(calf.id))?.damId;
  const damDob = records.animals.find((animal) => animal.id === damId)?.dob;
  const born = calf.dob ?? birth.date;
  return adjusted205DayWeight(
    birth,
    weaning,
    calf.sex,
    damDob === undefined ? undefined : damAgeAtCalving(new Date(damDob), new Date(born)),
  );
}

/** "205-day 578 lb unadjusted · 638 lb adjusted for a 2-year-old dam". */
export function weaningWords(unadjusted: number, adjusted: Adjusted205): string {
  const lb = (value: number) => `${Math.round(value).toLocaleString()} lb`;
  return adjusted.kind === "adjusted"
    ? `205-day ${lb(unadjusted)} unadjusted · ${lb(adjusted.weightLb)} adjusted for a ${adjusted.damAgeYears}-year-old dam`
    : `205-day ${lb(unadjusted)} unadjusted · ${adjusted.reason}`;
}
