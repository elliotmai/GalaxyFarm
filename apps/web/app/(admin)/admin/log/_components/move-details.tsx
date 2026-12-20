"use client";

import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

import { Check } from "@phosphor-icons/react/dist/ssr";

import {
  assignmentInSlot,
  canMoveInto,
  conflictingAssignments,
  encodeUlid,
  livesInHouse,
  moveToHouse,
  moveToZone,
  zoneAssignmentSchema,
  type Animal,
  type Ulid,
  type Zone,
  type ZoneAssignment,
} from "@galaxy-farm/core";
import {
  withCalvesAtFoot,
  type CalvingRecord,
  type CattleProfile,
} from "@galaxy-farm/module-cattle";

import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";

import { DetailsForm, forCount, whoLine, type DetailsProps } from "./log-parts";

import { useAnimalLabel } from "@/lib/local/use-animal-label";
/**
 * Moving animals (spec §5.1) — outside and inside, separately.
 *
 * An animal on this farm stands in two places at once: the pen or pasture it
 * lives on, and — some nights — a barn or stall it is shut in. The form lists
 * every place as one row. Picking a pasture moves her outside and leaves the
 * barn as it is; picking a barn moves her inside and leaves the pasture; "Not
 * inside" takes her out of the barn. One choice per move, so the two places
 * are changed in two moves rather than one.
 *
 * Every move goes through `moveToZone`, the one place every move on the farm
 * is decided — the herd screen, the Pen Board and the property map all use
 * it. It closes the assignment for the slot the zone implies and opens a new
 * one, so where a cow was in March survives; and it is a no-op for an animal
 * already standing there, reported rather than written twice. "Not inside"
 * closes the open inside assignment and opens nothing.
 *
 * A cow's unweaned calf goes with her (§6 — calves run with their dams until
 * weaning), whether or not it was picked: `withCalvesAtFoot` adds it, and the
 * confirmation says so, because a calf that moved without being chosen should
 * not be a surprise on the pen board.
 *
 * Pets live in the house (Eli, 2026-12-15): for dogs, cats and reptiles the
 * first row is "The house", which closes wherever they are, and "Not inside"
 * goes, because the house is where they come back to. A pet is in one place
 * at a time, so the barn closes its pasture (`onePlace`).
 */

/** Nothing picked yet. */
const KEEP = "";
/** The "Not inside" row: out of the barn, into no pen. */
const NONE = "none";
/** The "The house" row, for pets: home, out of every place. */
const HOUSE = "house";
/** A zone with this name stands for the house itself. */
const HOUSE_NAME = /^(the\s+)?house$/i;

export function MoveDetails({ propertyId, actorId, animals, onSaved }: DetailsProps) {
  const label = useAnimalLabel(propertyId);
  const query = { propertyId };
  const { records: zones, loading: zonesLoading } = useRecords<Zone>("zones", query);
  const { records: assignments } = useRecords<ZoneAssignment>("zoneAssignments", query);
  const { records: everyone } = useRecords<Animal>("animals", query);
  const { records: profiles } = useRecords<CattleProfile>("cattleProfiles", query);
  const { records: calvings } = useRecords<CalvingRecord>("calvingRecords", query);
  const placements = useMutations<ZoneAssignment>(
    "zoneAssignments",
    "zoneAssignments",
    zoneAssignmentSchema,
    propertyId,
    actorId,
  );

  const indoorZoneIds = useMemo(
    () => new Set(zones.filter((zone) => zone.indoor).map((zone) => zone.id)),
    [zones],
  );
  // Only where every one picked may go: no areas, gardens or chute, and a
  // coop only for poultry (Eli, 2026-12-16).
  const live = zones.filter(
    (zone) => zone.active && animals.every((animal) => canMoveInto(animal, zone)),
  );
  // Every one picked is a pet, so the house is a place to go and "Not inside" is not.
  const pets = animals.length > 0 && animals.every(livesInHouse);
  // A zone the household named "House" is the house: pets get it as their home
  // row, not a second place beside it (Eli, 2026-12-16).
  const houseZone = live.find((zone) => HOUSE_NAME.test(zone.name.trim()));
  const places = live.filter((zone) => !(pets && zone === houseZone));
  const outdoors = places.filter((zone) => !zone.indoor);
  const indoors = places.filter((zone) => zone.indoor);

  // The one place picked: a zone id, or NONE. A move opened from a place's page
  // (`?to=`) starts on that place; one that is not a live place picks nothing.
  // Read from the router: on the way here from Ask or a place's page,
  // `window.location` is still the page that was left.
  const params = useSearchParams();
  const [picked, setPicked] = useState(() => params.get("to") ?? KEEP);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const outside = outdoors.find((candidate) => candidate.id === picked);
  const inside = indoors.find((candidate) => candidate.id === picked);
  const petIds = new Set(animals.filter(livesInHouse).map((animal) => animal.id));
  const notInside = !pets && picked === NONE;
  const toHouse = pets && picked === HOUSE;

  // Where a single animal is now, so its current place is marked in the list.
  // With a run of animals there is no one "now", so nothing is marked.
  const only = animals.length === 1 ? animals[0] : undefined;
  const nowOutsideId =
    only === undefined
      ? undefined
      : assignmentInSlot(assignments, only.id, "outside", indoorZoneIds)?.zoneId;
  const nowInsideId =
    only === undefined
      ? undefined
      : assignmentInSlot(assignments, only.id, "inside", indoorZoneIds)?.zoneId;

  const nowHome = only !== undefined && nowOutsideId === undefined && nowInsideId === undefined;

  // A move is only worth saving if it lands somewhere new.
  function isNewPlace(): boolean {
    if (picked === KEEP) return false;
    if (!notInside && !toHouse && outside === undefined && inside === undefined) return false;
    if (only === undefined) return true;
    if (toHouse) return !nowHome;
    if (notInside) return nowInsideId !== undefined;
    return picked !== nowOutsideId && picked !== nowInsideId;
  }
  const canMove = isNewPlace();

  async function submit() {
    setError(undefined);
    if (!canMove) {
      setError("Pick a new place");
      return;
    }

    setBusy(true);
    try {
      let moved = 0;
      let already = 0;
      const followers: string[] = [];
      const party = withCalvesAtFoot(
        animals.map((animal) => animal.id),
        { animals: everyone, profiles, calvings, assignments, indoorZoneIds, asOf: new Date() },
      );
      for (const member of party) {
        const animal = { id: member.animalId };
        let changed = false;
        let stayed = false;

        for (const zone of [outside, inside]) {
          if (zone === undefined) continue;
          const at = new Date();
          const { closed, opened, alreadyThere } = moveToZone(
            assignments,
            {
              id: encodeUlid(at.getTime()) as Ulid,
              propertyId,
              createdAt: at,
              updatedAt: at,
              animalId: animal.id,
              zoneId: zone.id,
              indoor: zone.indoor,
              at,
              onePlace: petIds.has(animal.id),
            },
            indoorZoneIds,
          );

          // Closed before opened, as everywhere else: a crash between the two
          // leaves her nowhere for a moment rather than in two pens at once.
          for (const entry of closed) {
            await placements.update(entry.id, { periodTo: entry.periodTo });
          }
          if (opened !== undefined) {
            const result = await placements.create(opened);
            if (!result.ok) {
              setError("Could not save that move");
              return;
            }
          }
          if (alreadyThere) stayed = true;
          else changed = true;
        }

        if (toHouse) {
          const home = moveToHouse(assignments, animal.id, new Date());
          for (const entry of home.closed) {
            await placements.update(entry.id, { periodTo: entry.periodTo });
          }
          if (home.alreadyThere) stayed = true;
          else changed = true;
        }

        if (notInside) {
          const at = new Date();
          const open = conflictingAssignments(assignments, animal.id, "inside", indoorZoneIds);
          for (const entry of open) {
            await placements.update(entry.id, { periodTo: at });
          }
          if (open.length > 0) changed = true;
          else stayed = true;
        }

        if (member.withDamId !== undefined) {
          // Counted apart from the ones chosen: the headline is about what
          // was asked for, and the calves get a line of their own.
          if (changed) {
            const calf = everyone.find((candidate) => candidate.id === member.animalId);
            followers.push(
              calf === undefined || (calf.name === undefined && calf.tagNumber === undefined)
                ? "a calf"
                : label(calf),
            );
          }
          continue;
        }
        if (changed) moved += 1;
        else if (stayed) already += 1;
      }

      const where = [
        outside?.name,
        inside === undefined ? undefined : `inside ${inside.name}`,
        notInside ? "out of the barn" : undefined,
        toHouse ? "the house" : undefined,
      ]
        .filter((part) => part !== undefined)
        .join(", ");
      const calves =
        followers.length === 0
          ? ""
          : ` ${followers.length === 1 ? "Calf at foot" : "Calves at foot"} went too: ${followers.join(", ")}.`;
      onSaved({
        headline: `Saved for ${forCount(animals.length)}`,
        detail:
          (already === 0
            ? `Moved: ${where}.`
            : `${moved === 0 ? "Nobody moved" : `${forCount(moved)} moved`} — ${forCount(already)} already there.`) +
          calves,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <DetailsForm
      title="Move"
      who={whoLine(animals, label)}
      onSubmit={() => void submit()}
      submitLabel={`Move ${forCount(animals.length)}`}
      submitDisabled={!canMove}
      disabledReason="Pick a new place"
      busy={busy}
      error={error}
    >
      <ul aria-label="Places" className="flex flex-col gap-2">
        {pets ? (
          // A pet's home, first, and always a choice: bringing it in is one tap.
          <PlaceRow
            name={houseZone?.name ?? "The house"}
            detail="Home"
            picked={picked === HOUSE}
            current={nowHome}
            onPick={() => setPicked(HOUSE)}
          />
        ) : (
          // Not inside is always a choice, so taking her out of the barn is one tap.
          <PlaceRow
            name="Not in a stall"
            detail="Out of the barn or stall"
            picked={picked === NONE}
            current={only !== undefined && nowInsideId === undefined}
            onPick={() => setPicked(NONE)}
          />
        )}
        {places.map((zone) => (
          <PlaceRow
            key={zone.id}
            name={zone.name}
            detail={[
              zone.indoor ? "Stall for tonight" : "Pasture or pen",
              zone.resting ? "resting" : undefined,
            ]
              .filter((part) => part !== undefined)
              .join(" · ")}
            picked={picked === zone.id}
            current={
              only !== undefined &&
              (zone.indoor ? zone.id === nowInsideId : zone.id === nowOutsideId)
            }
            onPick={() => setPicked(zone.id)}
          />
        ))}
      </ul>

      {/* Resting pastures challenge a move (§5.1) — said, not refused. */}
      {outside?.resting === true ? (
        <p className="text-sm text-danger">{outside.name} is resting.</p>
      ) : null}
      {/* Said only once the places have loaded: before that, zero rows is not a fact. */}
      {pets || zonesLoading || outdoors.length > 0 ? null : (
        <p className="text-sm text-muted">No pastures yet. Add them in Farm, then Pastures.</p>
      )}
      {pets || zonesLoading || indoors.length > 0 ? null : (
        <p className="text-sm text-muted">
          No inside pens yet — mark a barn or stall as Inside in Farm, then Pastures.
        </p>
      )}
    </DetailsForm>
  );
}

/**
 * One place on the list: a large row, ticked when it is the one picked, and
 * marked "where she is now" when it is where the animal already is. The tick
 * and the words carry the state, not the colour alone.
 */
function PlaceRow({
  name,
  detail,
  picked,
  current,
  onPick,
}: {
  readonly name: string;
  readonly detail: string;
  readonly picked: boolean;
  readonly current: boolean;
  readonly onPick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={picked}
        onClick={onPick}
        className={[
          "flex min-h-14 w-full items-center justify-between gap-3 rounded-density border px-4 py-3 text-left",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action",
          picked ? "border-action bg-raised" : "border-rule bg-panel hover:border-edge",
        ].join(" ")}
      >
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="font-semibold text-ink">{name}</span>
          <span className="text-sm text-muted">{current ? `${detail} · now here` : detail}</span>
        </span>
        {picked ? (
          <Check aria-hidden size={20} weight="bold" className="shrink-0 text-action" />
        ) : null}
      </button>
    </li>
  );
}
