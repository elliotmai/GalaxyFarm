import { z } from "zod";

/**
 * The fifty states and the District, by postal code.
 *
 * A state is stored as its two letters because the rules that turn on it (a
 * health paper, a test, a permit) are written by state, and "Okla." and
 * "Oklahoma" would be two places to a comparison.
 */
export const US_STATES = [
  { code: "AL", name: "Alabama" },
  { code: "AK", name: "Alaska" },
  { code: "AZ", name: "Arizona" },
  { code: "AR", name: "Arkansas" },
  { code: "CA", name: "California" },
  { code: "CO", name: "Colorado" },
  { code: "CT", name: "Connecticut" },
  { code: "DE", name: "Delaware" },
  { code: "DC", name: "District of Columbia" },
  { code: "FL", name: "Florida" },
  { code: "GA", name: "Georgia" },
  { code: "HI", name: "Hawaii" },
  { code: "ID", name: "Idaho" },
  { code: "IL", name: "Illinois" },
  { code: "IN", name: "Indiana" },
  { code: "IA", name: "Iowa" },
  { code: "KS", name: "Kansas" },
  { code: "KY", name: "Kentucky" },
  { code: "LA", name: "Louisiana" },
  { code: "ME", name: "Maine" },
  { code: "MD", name: "Maryland" },
  { code: "MA", name: "Massachusetts" },
  { code: "MI", name: "Michigan" },
  { code: "MN", name: "Minnesota" },
  { code: "MS", name: "Mississippi" },
  { code: "MO", name: "Missouri" },
  { code: "MT", name: "Montana" },
  { code: "NE", name: "Nebraska" },
  { code: "NV", name: "Nevada" },
  { code: "NH", name: "New Hampshire" },
  { code: "NJ", name: "New Jersey" },
  { code: "NM", name: "New Mexico" },
  { code: "NY", name: "New York" },
  { code: "NC", name: "North Carolina" },
  { code: "ND", name: "North Dakota" },
  { code: "OH", name: "Ohio" },
  { code: "OK", name: "Oklahoma" },
  { code: "OR", name: "Oregon" },
  { code: "PA", name: "Pennsylvania" },
  { code: "RI", name: "Rhode Island" },
  { code: "SC", name: "South Carolina" },
  { code: "SD", name: "South Dakota" },
  { code: "TN", name: "Tennessee" },
  { code: "TX", name: "Texas" },
  { code: "UT", name: "Utah" },
  { code: "VT", name: "Vermont" },
  { code: "VA", name: "Virginia" },
  { code: "WA", name: "Washington" },
  { code: "WV", name: "West Virginia" },
  { code: "WI", name: "Wisconsin" },
  { code: "WY", name: "Wyoming" },
] as const;

export type UsState = (typeof US_STATES)[number]["code"];

const CODES = US_STATES.map((state) => state.code) as [UsState, ...UsState[]];

export const usStateSchema = z.enum(CODES);

export function isUsState(value: string | undefined | null): value is UsState {
  return typeof value === "string" && (CODES as readonly string[]).includes(value);
}

/**
 * A state from what a lookup or a person wrote: "TX", "tx" or "Texas". One
 * address service answers with the code and another with the name.
 */
export function stateFrom(text: string | undefined | null): UsState | undefined {
  const wanted = text?.trim().toLowerCase() ?? "";
  if (wanted === "") return undefined;
  return US_STATES.find(
    (state) => state.code.toLowerCase() === wanted || state.name.toLowerCase() === wanted,
  )?.code;
}

/** "Oklahoma" for "OK"; the code itself for anything that is not a state. */
export function stateName(code: string): string {
  return US_STATES.find((state) => state.code === code)?.name ?? code;
}

/**
 * Whether a trip leaves the state. False while either end is unknown: a
 * warning about papers for a trip nobody has said is out of state would be
 * on every show and every sale, and would be ignored on the one that matters.
 */
export function crossesStateLine(
  home: UsState | undefined | null,
  to: UsState | undefined | null,
): boolean {
  return isUsState(home) && isUsState(to) && home !== to;
}
