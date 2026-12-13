import {
  primaryPhone,
  TAG_COLOR_LABELS,
  type Animal,
  type Contact,
  type Ulid,
} from "@galaxy-farm/core";
import {
  bredInGroup,
  byTag,
  calvesAtSide,
  cowsStillHere,
  dropHead,
  groupDay,
  ownerSteps,
  PROTOCOL_STEPS,
  protocolTimeline,
  STEP_DAYS,
  STEP_LABELS,
  unidentifiedHead,
  type BreedingGroup,
  type BreedingRecord,
  type GroupDropOff,
  type ProtocolStepKey,
  type SemenInventory,
} from "@galaxy-farm/module-cattle";

import { formatPhone } from "@/lib/phone-format";

import { formatDay, ownerCowLabel, serviceLine } from "./format";

/**
 * His breeding sheet, one per owner (AI-R17, spec decision 96).
 *
 * He keeps a paper sheet for each owner in a group: the group's details on
 * top and a row per cow for what was done to her. The filled sheet is the
 * record until somebody photographs it and enters what it says, so the app
 * does two things with it and no more: it holds the photo on the owner's
 * drop-off, and it prints a blank one with what it already knows filled in.
 *
 * Pure, so the rows and the columns are tested without a browser.
 */

/** What a sheet photo hangs off: one owner's drop-off in one group. */
export const SHEET_PHOTO_ENTITY = "GroupDropOff";

/** The farm's own cows have no drop-off: the sheet he keeps for them hangs off the group. */
export const OUR_SHEET_PHOTO_ENTITY = "BreedingGroup";

/** In the sheet's address, the farm's own cows, where an owner's drop-off id would be. */
export const OURS = "ours";

/**
 * The cows one sheet is about: an owner's drop-off, or the farm's own cows in
 * the group, which are a list of animals and the bulls planned for them.
 */
export type SheetHerd = Pick<GroupDropOff, "animalIds"> &
  Partial<
    Pick<
      GroupDropOff,
      | "cows"
      | "service"
      | "ownerPullsCidrs"
      | "droppedOffOn"
      | "pickUpOn"
      | "pickedUpOn"
      | "expectedHead"
      | "breedingOn"
      | "site"
      | "notes"
    >
  >;

/** The farm's own cows in a group, as a sheet reads them. */
export function ourHerd(group: Pick<BreedingGroup, "animalIds" | "cows">): SheetHerd {
  return { animalIds: group.animalIds, ...(group.cows === undefined ? {} : { cows: group.cows }) };
}

/** Blank rows after the last cow, for one they bring that nobody said was coming. */
export const SPARE_ROWS = 2;

export interface SheetStep {
  readonly key: ProtocolStepKey;
  readonly label: string;
  /** The protocol's day for it, as the column head says it. */
  readonly day: string;
  /** The owner does this one at home, so the farm has nothing to write. */
  readonly atHome: boolean;
}

export interface SheetRow {
  readonly id: string;
  /** Her tag or name. Absent on a blank row. */
  readonly cow?: string;
  /** Tag color, hide color and marks her name does not already say: paper has no colored tag. */
  readonly detail?: string;
  /** The bull planned for her, to circle or write over. */
  readonly planned?: string;
}

export interface SheetFact {
  readonly label: string;
  readonly value: string;
}

export interface BlankSheet {
  readonly owner: string;
  readonly group: string;
  readonly facts: readonly SheetFact[];
  readonly steps: readonly SheetStep[];
  readonly rows: readonly SheetRow[];
  readonly note?: string;
}

type SheetCow = Pick<
  Animal,
  "id" | "tagNumber" | "name" | "tagColor" | "color" | "marks" | "ownership" | "ownerId"
> & { readonly secondTag?: string | undefined };

export function blankSheet({
  group,
  drop,
  owner,
  animals,
  contacts,
}: {
  readonly group: Pick<BreedingGroup, "name" | "startsOn" | "notes">;
  readonly drop: SheetHerd;
  /** Absent for the farm's own cows, whose sheet is headed "Our cows". */
  readonly owner: Pick<Contact, "name" | "phones"> | undefined;
  readonly animals: readonly SheetCow[];
  readonly contacts: readonly Pick<Contact, "id" | "name" | "lastName">[];
}): BlankSheet {
  const theirs = ownerSteps(drop);
  const phone = owner === undefined ? undefined : primaryPhone(owner);
  const onSite = drop.service === "on_site";
  const calves = calvesAtSide(drop);
  // A blank sheet is for the cows still to be worked: one already home is off
  // it. Once the owner has picked up, nothing is left to work, and the sheet is
  // the round's record written out again, so it lists every cow they brought.
  const ids = new Set<Ulid>(drop.pickedUpOn === undefined ? cowsStillHere(drop) : drop.animalIds);
  const cows = animals.filter((animal) => ids.has(animal.id)).sort(byTag);
  const blanks = (drop.pickedUpOn === undefined ? unidentifiedHead(drop) : 0) + SPARE_ROWS;
  const notes = [drop.notes, group.notes].filter(
    (note): note is string => note !== undefined && note.trim() !== "",
  );

  // An owner's day: the visit to their farm, or the day they drop off.
  const day = onSite ? (drop.breedingOn ?? drop.droppedOffOn) : drop.droppedOffOn;

  return {
    owner: owner?.name ?? "Our cows",
    group: group.name,
    facts: [
      ...(phone === undefined ? [] : [{ label: "Phone", value: formatPhone(phone) }]),
      { label: "Head", value: String(dropHead(drop)) },
      // What the farm does for an owner. Our own cows get everything, and need no line to say so.
      ...(owner === undefined
        ? []
        : [{ label: "Service", value: serviceLine(drop) ?? "Everything here" }]),
      ...(day === undefined
        ? []
        : [
            onSite
              ? {
                  label: "Breeding at their farm",
                  value: `${formatDay(day)}${drop.site === undefined ? "" : `, ${drop.site}`}`,
                }
              : { label: "Drop-off", value: formatDay(day) },
          ]),
      ...(onSite || drop.pickUpOn === undefined
        ? []
        : [{ label: "Pick-up", value: formatDay(drop.pickUpOn) }]),
      ...protocolTimeline(group)
        // The two shot days head their own columns below.
        .filter((entry) => entry.label === "Heat watch" || entry.label === "Breed on heat")
        .map((entry) => ({
          label: entry.label,
          value:
            entry.to === undefined
              ? `from ${formatDay(entry.from)}`
              : `${formatDay(entry.from)} to ${formatDay(entry.to)}`,
        })),
    ],
    steps: PROTOCOL_STEPS.map((key) => ({
      key,
      label: STEP_LABELS[key],
      day: formatDay(groupDay(group, STEP_DAYS[key])),
      atHome: theirs.includes(key),
    })),
    rows: [
      ...cows.map((cow): SheetRow => {
        const label = ownerCowLabel(cow, contacts, { headed: true });
        // A customer's cow already goes by her tag color, or with no tag by her
        // color and marks (decision 71): nothing is printed twice on one row.
        // Whether her name says a thing is asked of the name itself (take the
        // thing away and see if the name changes), never guessed from its
        // letters: marks "1" are not lost to tag 21, nor a red hide to a red tag.
        const said = (less: Partial<Pick<SheetCow, "tagColor" | "color" | "marks">>) =>
          ownerCowLabel({ ...cow, ...less }, contacts, { headed: true }) !== label;
        const text = (value: string | undefined) =>
          value === undefined || value.trim() === "" ? undefined : value.trim();
        const tagColor = cow.tagColor === undefined ? undefined : TAG_COLOR_LABELS[cow.tagColor];
        const detail = [
          tagColor === undefined || said({ tagColor: undefined }) ? undefined : `${tagColor} tag`,
          said({ color: undefined }) ? undefined : text(cow.color),
          said({ marks: undefined }) ? undefined : text(cow.marks),
          calves.has(cow.id) ? "calf at side" : undefined,
        ].filter((part): part is string => part !== undefined);
        const planned = drop.cows?.find((plan) => plan.animalId === cow.id)?.sireName;
        return {
          id: cow.id,
          cow: label,
          ...(detail.length === 0 ? {} : { detail: detail.join(", ") }),
          ...(planned === undefined || planned.trim() === "" ? {} : { planned }),
        };
      }),
      ...Array.from({ length: blanks }, (_, index): SheetRow => ({ id: `blank-${index}` })),
    ],
    ...(notes.length === 0 ? {} : { note: notes.join("\n") }),
  };
}

/** One of this owner's cows bred this round, and the bull on her breeding if one is. */
export interface BullRow<A> {
  readonly cow: A;
  readonly breeding: BreedingRecord;
  readonly bull: string | undefined;
}

/**
 * The owner's cows bred in this group, by tag, each with the bull her breeding
 * names. He taps Bred and writes the bull on his sheet (the owner, 2026-12-10),
 * so these are the rows the office fills in from its photo.
 */
export function bullRows<A extends Pick<Animal, "id" | "tagNumber" | "name">>({
  group,
  drop,
  animals,
  breedings,
  straws,
}: {
  readonly group: Pick<BreedingGroup, "id">;
  readonly drop: Pick<GroupDropOff, "animalIds">;
  readonly animals: readonly A[];
  readonly breedings: readonly BreedingRecord[];
  readonly straws: readonly Pick<SemenInventory, "id" | "sireName">[];
}): BullRow<A>[] {
  return animals
    .filter((animal) => drop.animalIds.includes(animal.id))
    .sort(byTag)
    .flatMap((cow) => {
      const breeding = bredInGroup({ group }, cow.id, breedings);
      return breeding === undefined ? [] : [{ cow, breeding, bull: bullOf(breeding, straws) }];
    });
}

/** The bull a breeding names: his name as written, or the name on its straw. */
export function bullOf(
  breeding: Pick<BreedingRecord, "sireName" | "semenInventoryId">,
  straws: readonly Pick<SemenInventory, "id" | "sireName">[],
): string | undefined {
  const named = breeding.sireName?.trim();
  if (named !== undefined && named !== "") return named;
  return straws.find((straw) => straw.id === breeding.semenInventoryId)?.sireName;
}
