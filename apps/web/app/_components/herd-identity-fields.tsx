"use client";

import { TextInput } from "@galaxy-farm/ui";

/**
 * Color, marks and breed: how an animal is told apart in a pen when the tag
 * does not settle it (Eli, 2026-12-01). The words the ZNT cattle were actually
 * described with are offered as suggestions, but anything can be typed.
 *
 * Color is required. Marks is the physical identifier of the herd key:
 * brands, build, markings. Two black cows with green tags are told apart by
 * "taller" and "shorter" here when their numbers do not do it.
 */

export const COLOR_SUGGESTIONS = [
  "Black",
  "Red",
  "Light red",
  "Dark red",
  "Black baldie",
  "Red baldie",
  "Red, white face",
  "Black and white",
  "Red and white",
  "Roan",
  "Red roan",
  "Blue roan",
  "White",
  "Gray",
  "Smoky",
  "Brindle",
  "Dun",
  "Yellow",
  "Tan",
  "Spotted",
] as const;

export const BREED_SUGGESTIONS = [
  "Angus",
  "Red Angus",
  "Hereford",
  "Brangus",
  "Red Brangus",
  "Brahman",
  "Charolais",
  "Simmental",
  "SimAngus",
  "Shorthorn",
  "Maine-Anjou",
  "Chianina",
  "Limousin",
  "Beefmaster",
  "Santa Gertrudis",
  "Crossbred",
] as const;

export interface HerdIdentity {
  readonly color: string;
  readonly marks: string;
  readonly breed: string;
}

export function HerdIdentityFields({
  value,
  onChange,
  errors,
  idPrefix,
  showBreed = true,
}: {
  readonly value: HerdIdentity;
  readonly onChange: (value: HerdIdentity) => void;
  readonly errors?: Readonly<Record<string, string | undefined>>;
  /** Keeps the suggestion lists' ids unique when two forms share a page. */
  readonly idPrefix: string;
  readonly showBreed?: boolean;
}) {
  const colors = `${idPrefix}-colors`;
  const breeds = `${idPrefix}-breeds`;
  return (
    <>
      <TextInput
        label="Color"
        required
        list={colors}
        autoComplete="off"
        value={value.color}
        error={errors?.["color"]}
        hint="How she looks from across the pen. Red, black baldie, roan."
        onChange={(event) => onChange({ ...value, color: event.target.value })}
      />
      <datalist id={colors}>
        {COLOR_SUGGESTIONS.map((color) => (
          <option key={color} value={color} />
        ))}
      </datalist>
      <TextInput
        label="Marks"
        autoComplete="off"
        value={value.marks}
        error={errors?.["marks"]}
        hint="Brands, build, markings. H122 brand, taller, white sock."
        onChange={(event) => onChange({ ...value, marks: event.target.value })}
      />
      {showBreed ? (
        <>
          <TextInput
            label="Breed"
            list={breeds}
            autoComplete="off"
            value={value.breed}
            error={errors?.["breed"]}
            onChange={(event) => onChange({ ...value, breed: event.target.value })}
          />
          <datalist id={breeds}>
            {BREED_SUGGESTIONS.map((breed) => (
              <option key={breed} value={breed} />
            ))}
          </datalist>
        </>
      ) : null}
    </>
  );
}

/** The three as record fields: blank is no value, so clearing one clears it. */
export function identityFields(value: HerdIdentity): {
  color: string | undefined;
  marks: string | undefined;
  breed: string | undefined;
} {
  const clean = (text: string) => (text.trim() === "" ? undefined : text.trim());
  return { color: clean(value.color), marks: clean(value.marks), breed: clean(value.breed) };
}
