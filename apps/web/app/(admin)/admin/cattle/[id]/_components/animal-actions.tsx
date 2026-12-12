"use client";

import { usePathname } from "next/navigation";
import type { Animal, Ulid } from "@galaxy-farm/core";
import type { CattleClass } from "@galaxy-farm/module-cattle";

import { ActionLink, PhotoAction, WhatHappened } from "@/app/(admin)/_components/animal-page";
import { logHref as logFlowHref } from "@/app/(admin)/admin/log/_components/log-kinds";
import { canRecordDeath, canTestFertility } from "@/lib/herd-events";

/**
 * What happened to her, as six big buttons (V2 Animal, look K5).
 *
 * Five lead, chosen by what state she is in, and the likeliest is first and
 * filled in: a bred cow leads with Calved, an open cow with In heat, a calf
 * with Weighed, a bull with Fertility test. The sixth is More, which opens
 * every other kind under the grid, Died and Photo included, so nothing is lost
 * by the choice.
 *
 * Each opens the Log flow with this animal already chosen and the kind of
 * record already picked, so recording a shot from her page is the shot's
 * details and nothing else. The Log owns every write; these are only ways in.
 *
 * Photo is the exception. It is the camera, straight away, through the same
 * photo pipeline the gallery uses — issue #9's "a photo is ≤2 taps from the
 * animal's profile" — and the picture queues on the device, so it works in a
 * pen with no signal.
 *
 * The tiles themselves are shared with the other animals' pages
 * (`(admin)/_components/animal-page.tsx`); what is particular to a cow is
 * which kinds there are and which ones lead.
 */

export const LOG_KINDS = [
  "treatment",
  "weight",
  "calving",
  "heat",
  "breeding",
  "move",
  "photo",
  "note",
  "death",
  "fertility",
] as const;
export type LogKind = (typeof LOG_KINDS)[number];

/** Said as answers to "What happened?". */
const LABELS: Readonly<Record<LogKind, string>> = {
  treatment: "Treated",
  weight: "Weighed",
  calving: "Calved",
  heat: "In heat",
  breeding: "Bred",
  move: "Moved",
  photo: "Photo",
  note: "Note",
  death: "Died",
  fertility: "Fertility test",
};

/** Whether this animal can take a kind at all: a death for a living cow, a fertility test for a bull. */
function offeredFor(kind: LogKind, animal: Animal): boolean {
  if (kind === "death") return canRecordDeath(animal);
  if (kind === "fertility") return canTestFertility(animal);
  return true;
}

/**
 * The state the leading tiles are chosen from. Worked out by the page from the
 * same helpers its header and Coming up use, so the tiles never disagree with
 * the rest of the page.
 */
export interface AnimalState {
  readonly cattleClass: CattleClass | undefined;
  /** She has a calving due (a bred cow on our side). */
  readonly bred: boolean;
}

/** How many kinds lead; More is the sixth button. */
const LEADING = 5;

/** The order the kinds lead in for this state; the first five that apply show as tiles. */
export function leadingKinds(state: AnimalState): readonly LogKind[] {
  if (state.cattleClass === "bull") {
    return ["fertility", "treatment", "weight", "breeding", "move"];
  }
  if (state.cattleClass === "calf") return ["weight", "treatment", "move", "note", "photo"];
  if (state.bred) return ["calving", "treatment", "weight", "move", "note"];
  if (state.cattleClass === "cow" || state.cattleClass === "heifer") {
    return ["heat", "breeding", "treatment", "weight", "move"];
  }
  return ["treatment", "weight", "move", "note", "photo"];
}

/**
 * The Log flow's address for one kind of record about one animal, closing
 * back to `from` — her page — rather than to Today.
 */
export function logHref(kind: LogKind, animalId: Ulid, from?: string | null): string {
  return logFlowHref({ kind, animals: [animalId], from });
}

export function AnimalActions({
  animal,
  propertyId,
  actorId,
  state,
}: {
  readonly animal: Animal;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly state: AnimalState;
}) {
  const pathname = usePathname();
  const animalId = animal.id;
  const offered = LOG_KINDS.filter((kind) => offeredFor(kind, animal));
  const lead = leadingKinds(state)
    .filter((kind) => offered.includes(kind))
    .slice(0, LEADING);
  // Everything else, in the order the Log lists them, under "More".
  const rest = offered.filter((kind) => !lead.includes(kind));

  const tile = (kind: LogKind, first = false) =>
    kind === "photo" ? (
      <PhotoAction key={kind} animalId={animalId} propertyId={propertyId} actorId={actorId} />
    ) : (
      <ActionLink key={kind} href={logHref(kind, animalId, pathname)} icon={kind} lead={first}>
        {LABELS[kind]}
      </ActionLink>
    );

  return (
    <WhatHappened
      subject="animal"
      more={rest.length === 0 ? undefined : rest.map((kind) => tile(kind))}
    >
      {lead.map((kind, index) => tile(kind, index === 0))}
    </WhatHappened>
  );
}
