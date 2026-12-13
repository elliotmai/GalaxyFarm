"use client";

import { Select, TextInput, toOptions } from "@galaxy-farm/ui";
import { CALF_VIGOR, type CalfVigor } from "@galaxy-farm/module-cattle";

import type { TwinInput } from "@/lib/calving-flow";

/**
 * The second calf of twins, as a form holds it (CATTLE-R3).
 *
 * The calving screen, the log and the calving's edit sheet all ask for the
 * same five things, so the fields, the check and the mapping onto the flow
 * live here once.
 */

export type CalfSexChoice = "male" | "female" | "unknown";

export interface TwinDraft {
  readonly vigor: CalfVigor;
  readonly sex: CalfSexChoice;
  readonly tag: string;
  readonly color: string;
  readonly weight: string;
}

export const NEW_TWIN: TwinDraft = {
  vigor: "vigorous",
  sex: "unknown",
  tag: "",
  color: "",
  weight: "",
};

export const CALF_SEX_OPTIONS: readonly {
  readonly value: CalfSexChoice;
  readonly label: string;
}[] = [
  { value: "unknown", label: "unknown" },
  { value: "female", label: "heifer" },
  { value: "male", label: "bull" },
];

/** What stops the second calf being saved, or nothing. */
export function twinProblem(
  twin: TwinDraft,
  options: { readonly customerCalf?: boolean | undefined; readonly firstTag?: string | undefined },
): string | undefined {
  if (twin.vigor === "stillborn") return undefined;

  const tag = twin.tag.trim();
  if (options.customerCalf === true) {
    if (tag === "" && twin.color.trim() === "") {
      return "Give the second calf's color, or its tag once it has one, so it can be found";
    }
  } else if (tag === "") {
    return "Give the second calf a tag. An animal with no tag and no name cannot be found later";
  }
  // Two animals wearing one tag is found out at weaning, when nobody can tell
  // which weight belongs to which calf.
  if (tag !== "" && tag.toLowerCase() === (options.firstTag ?? "").trim().toLowerCase()) {
    return "The two calves need different tags";
  }
  return undefined;
}

/** The draft, as the calving flow takes it. */
export function twinInput(twin: TwinDraft, customerCalf = false): TwinInput {
  const live = twin.vigor !== "stillborn";
  const color = twin.color.trim();
  return {
    vigor: twin.vigor,
    // A dead calf's sex is kept when it was looked at; "unknown" is not a fact.
    ...(live || twin.sex !== "unknown" ? { calfSex: twin.sex } : {}),
    ...(twin.weight === "" ? {} : { birthWeightLb: Number(twin.weight) }),
    calfTag: live ? twin.tag.trim() : "",
    ...(live && customerCalf && color !== "" ? { calfColor: color } : {}),
  };
}

export function TwinFields({
  twin,
  onChange,
  customerCalf = false,
}: {
  readonly twin: TwinDraft;
  readonly onChange: (changes: Partial<TwinDraft>) => void;
  /** A customer's calf: the tag is optional and color is asked for. */
  readonly customerCalf?: boolean | undefined;
}) {
  const live = twin.vigor !== "stillborn";

  return (
    <fieldset className="flex flex-col gap-density">
      <legend className="gf-label mb-1">The second calf</legend>
      <div className="grid grid-cols-1 gap-density sm:grid-cols-2">
        <Select
          label="Second calf vigor"
          value={twin.vigor}
          onChange={(event) => onChange({ vigor: event.target.value as CalfVigor })}
          options={toOptions(CALF_VIGOR)}
        />
        <Select
          label="Second calf sex"
          value={twin.sex}
          onChange={(event) => onChange({ sex: event.target.value as CalfSexChoice })}
          options={CALF_SEX_OPTIONS}
        />
        {live ? (
          <TextInput
            label={customerCalf ? "Second calf tag (optional)" : "Second calf tag"}
            hint={customerCalf ? "Leave blank until the calf has a tag." : "The next one free."}
            value={twin.tag}
            onChange={(event) => onChange({ tag: event.target.value })}
            required={!customerCalf}
          />
        ) : null}
        {live && customerCalf ? (
          <TextInput
            label="Second calf color"
            hint="Used to find the calf until it has a tag."
            value={twin.color}
            onChange={(event) => onChange({ color: event.target.value })}
          />
        ) : null}
        <TextInput
          label="Second calf birth weight (lb)"
          type="number"
          inputMode="decimal"
          value={twin.weight}
          onChange={(event) => onChange({ weight: event.target.value })}
        />
      </div>
    </fieldset>
  );
}
