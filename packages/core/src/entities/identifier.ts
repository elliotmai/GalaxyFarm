import { z } from "zod";

/**
 * The numbers an animal is known by outside the farm (design requirements
 * 2026-12-10, CATTLE-R8, AI-R23).
 *
 * The farm's own ear tag says who she is in the pen. These say who she is to
 * a vet, a state line or a sale barn: the official eartag the federal rule
 * asks for, the calfhood vaccination tag, a tattoo. One of each kind, on the
 * animal, so a paper that needs the number reads it from one place.
 *
 * A list, not a column per kind, because each is the same three facts. A dog
 * or a cat has its own three (PETS-R2): the microchip a shelter's scanner
 * reads, the rabies tag on the collar, and a license where a town asks for
 * one. No dog here is licensed, so nothing is ever owed or reminded about it.
 */
export const IDENTIFIER_KINDS = [
  "official_eartag",
  "calfhood_tag",
  "tattoo",
  "microchip",
  "rabies_tag",
  "license",
] as const;
export type IdentifierKind = (typeof IDENTIFIER_KINDS)[number];

export const IDENTIFIER_LABELS: Readonly<Record<IdentifierKind, string>> = {
  official_eartag: "Official eartag",
  calfhood_tag: "Calfhood vaccination tag",
  tattoo: "Tattoo",
  microchip: "Microchip",
  rabies_tag: "Rabies tag",
  license: "License",
};

/**
 * The kinds a species is asked for, in the order they are offered.
 *
 * What a form offers, not what a record may hold: a number already on file
 * under another kind stays readable and editable, because refusing a save
 * over a line somebody typed last year helps nobody. A reptile is not
 * vaccinated for rabies or licensed, so a microchip is all it is asked for.
 */
export function identifierKindsFor(species: string): readonly IdentifierKind[] {
  if (species === "dog" || species === "cat") return ["microchip", "rabies_tag", "license"];
  if (species === "reptile") return ["microchip"];
  return ["official_eartag", "calfhood_tag", "tattoo"];
}

export interface AnimalIdentifier {
  readonly kind: IdentifierKind;
  readonly value: string;
  /**
   * The day somebody read it off the animal and it matched what is written
   * here. Blank means it was copied from a paper and nobody has looked.
   */
  readonly checkedOn?: Date | undefined;
}

export const animalIdentifierSchema = z.object({
  kind: z.enum(IDENTIFIER_KINDS),
  value: z.string().trim().min(1, "Type the number, or take the line off").max(40),
  checkedOn: z.coerce.date().optional(),
});

export const animalIdentifiersSchema = z
  .array(animalIdentifierSchema)
  .max(IDENTIFIER_KINDS.length)
  .refine((list) => new Set(list.map((entry) => entry.kind)).size === list.length, {
    message: "One of each kind: change the one that is there",
  });

/** The identifier of one kind, when she has it. */
export function identifierOf(
  animal: { readonly identifiers?: readonly AnimalIdentifier[] | undefined },
  kind: IdentifierKind,
): AnimalIdentifier | undefined {
  return animal.identifiers?.find((entry) => entry.kind === kind);
}

/**
 * The list with one kind set, changed or taken off.
 *
 * A blank value takes the line off: an identifier with no number is nothing
 * to read to a vet, and it would count as "has one" everywhere that asks.
 */
export function withIdentifier(
  identifiers: readonly AnimalIdentifier[] | undefined,
  next: AnimalIdentifier,
): AnimalIdentifier[] {
  const others = (identifiers ?? []).filter((entry) => entry.kind !== next.kind);
  const value = next.value.trim();
  if (value === "") return others;
  const entry: AnimalIdentifier = { kind: next.kind, value };
  const ordered = [
    ...others,
    next.checkedOn === undefined ? entry : { ...entry, checkedOn: next.checkedOn },
  ];
  return ordered.sort(
    (left, right) => IDENTIFIER_KINDS.indexOf(left.kind) - IDENTIFIER_KINDS.indexOf(right.kind),
  );
}

/**
 * What looks wrong about an official eartag number, or undefined.
 *
 * Only the one mistake that can be told from the number itself: an "840" tag
 * (the electronic kind the rule now asks for) is fifteen digits, and a digit
 * dropped while typing it off an ear is the common slip. A metal tag has no
 * fixed shape across states, so anything else is left alone. A hint, never a
 * refusal: the tag in her ear is the authority.
 */
export function officialTagHint(value: string): string | undefined {
  const digits = value.replace(/[\s-]/g, "");
  if (!digits.startsWith("840") || !/^\d+$/.test(digits)) return undefined;
  return digits.length === 15 ? undefined : `An 840 tag has 15 digits. This has ${digits.length}.`;
}
