"use client";

import { usePathname } from "next/navigation";

import type { Animal, Ulid } from "@galaxy-farm/core";
import type { CattleClass } from "@galaxy-farm/module-cattle";

import {
  ActionGrid,
  ActionLink,
  MoreDisclosure,
  PhotoAction,
} from "@/app/(admin)/_components/animal-page";
import { logHref as logFlowHref } from "@/app/(admin)/admin/log/_components/log-kinds";
import { canRecordDeath, canTestFertility } from "@/lib/herd-events";

/**
 * The things people do to an animal, as big buttons (V2 Animal).
 *
 * Four tiles lead, chosen by what state she is in: a bred cow leads with
 * Calving, an open cow with Heat, a calf with Weight, a bull with Fertility
 * test. Every other kind stays one tap away under "More", Death and Photo
 * included, so nothing is lost by the choice.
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

const LABELS: Readonly<Record<LogKind, string>> = {
  treatment: "Treatment",
  weight: "Weight",
  calving: "Calving",
  heat: "Heat",
  breeding: "Breeding",
  move: "Move",
  photo: "Photo",
  note: "Note",
  death: "Death",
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

/** The order the kinds lead in for this state; the first four that apply show as tiles. */
function leadingKinds(state: AnimalState): readonly LogKind[] {
  if (state.cattleClass === "bull") return ["fertility", "treatment", "weight", "breeding"];
  if (state.cattleClass === "calf") return ["weight", "treatment", "move", "note"];
  if (state.bred) return ["calving", "treatment", "weight", "note"];
  if (state.cattleClass === "cow" || state.cattleClass === "heifer") {
    return ["heat", "breeding", "treatment", "weight"];
  }
  return ["treatment", "weight", "move", "note"];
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
    .slice(0, 4);
  // Everything else, in the order the Log lists them, under "More".
  const rest = offered.filter((kind) => !lead.includes(kind));

  const tile = (kind: LogKind) =>
    kind === "photo" ? (
      <PhotoAction key={kind} animalId={animalId} propertyId={propertyId} actorId={actorId} />
    ) : (
      <ActionLink key={kind} href={logHref(kind, animalId, pathname)} icon={kind}>
        {LABELS[kind]}
      </ActionLink>
    );

  return (
    <div className="flex flex-col gap-density">
      <ActionGrid label="Log for this animal">{lead.map(tile)}</ActionGrid>
      {rest.length === 0 ? null : (
        <MoreDisclosure label="More">
          <ActionGrid label="More things to log for this animal">{rest.map(tile)}</ActionGrid>
        </MoreDisclosure>
      )}
    </div>
  );
}
