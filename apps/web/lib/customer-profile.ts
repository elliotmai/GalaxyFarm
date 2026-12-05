import type { Animal, Contact, Ulid } from "@galaxy-farm/core";
import {
  dropHead,
  draftTotalCents,
  type BreedingGroup,
  type BreedingRecord,
  type GroupDropOff,
  type GroupInvoice,
  type HealthRecord,
  type SemenInventory,
} from "@galaxy-farm/module-cattle";

/**
 * What the Customers screens say about one customer, worked out from the
 * records that name them (Eli, 2026-12-05).
 *
 * Pure, and tolerant of thin records: history parsed from old invoices will
 * arrive with a date and a few words and little else, so every field the
 * screens print is optional here and a missing one is left out, never faked.
 */

export type Where =
  | { readonly kind: "here"; readonly groupName: string; readonly pickUpOn?: Date | undefined }
  | { readonly kind: "home"; readonly lastHere?: Date | undefined };

export interface HerdMember {
  readonly animal: Animal;
  readonly where: Where;
}

export interface TimelineEntry {
  readonly id: string;
  readonly date: Date;
  readonly kind: "visit" | "breeding" | "health" | "invoice";
  readonly title: string;
  readonly detail?: string | undefined;
  /** Where an entry came from when it was not typed in here, e.g. "Invoice 1042". */
  readonly source?: string | undefined;
}

export interface CustomerProfile {
  readonly herd: readonly HerdMember[];
  readonly headHere: number;
  readonly nextPickUp?: Date | undefined;
  readonly toEnterCents: number;
  readonly toEnterCount: number;
  readonly straws: number;
  readonly timeline: readonly TimelineEntry[];
}

export interface CustomerRecords {
  readonly animals: readonly Animal[];
  readonly dropOffs: readonly GroupDropOff[];
  readonly groups: readonly BreedingGroup[];
  readonly invoices: readonly GroupInvoice[];
  readonly semen: readonly SemenInventory[];
  readonly breedings: readonly BreedingRecord[];
  readonly health: readonly HealthRecord[];
}

const live = <T extends { readonly deletedAt?: Date | undefined }>(row: T) =>
  row.deletedAt === undefined;

const time = (date: Date) => new Date(date).getTime();

/** Is this drop-off on the farm at `now`: dropped off, not yet picked up. */
export function isHere(drop: GroupDropOff, now: Date): boolean {
  return live(drop) && drop.pickedUpOn === undefined && time(drop.droppedOffOn) <= now.getTime();
}

export function customerProfile(
  contact: Pick<Contact, "id">,
  records: CustomerRecords,
  now: Date,
): CustomerProfile {
  const drops = records.dropOffs.filter((drop) => live(drop) && drop.ownerId === contact.id);
  const groupName = (id: Ulid) =>
    records.groups.find((group) => group.id === id)?.name ?? "A breeding group";

  const mine = records.animals.filter(
    (animal) => live(animal) && animal.ownerId === contact.id && animal.ownership === "client",
  );
  const mineIds = new Set(mine.map((animal) => animal.id));

  const herd: HerdMember[] = mine.map((animal) => {
    const here = drops.find((drop) => isHere(drop, now) && drop.animalIds.includes(animal.id));
    if (here !== undefined) {
      return {
        animal,
        where: { kind: "here", groupName: groupName(here.groupId), pickUpOn: here.pickUpOn },
      };
    }
    const past = drops
      .filter((drop) => drop.animalIds.includes(animal.id))
      .sort((a, b) => time(b.droppedOffOn) - time(a.droppedOffOn))[0];
    return { animal, where: { kind: "home", lastHere: past?.droppedOffOn } };
  });

  const present = drops.filter((drop) => isHere(drop, now));
  const pickUps = present
    .map((drop) => drop.pickUpOn)
    .filter((date): date is Date => date !== undefined)
    .sort((a, b) => time(a) - time(b));

  const invoices = records.invoices.filter((draft) => live(draft) && draft.ownerId === contact.id);
  const toEnter = invoices.filter((draft) => draft.status !== "entered");

  const timeline: TimelineEntry[] = [
    ...drops.map((drop): TimelineEntry => ({
      id: `drop-${drop.id}`,
      date: drop.droppedOffOn,
      kind: "visit",
      title: `${dropHead(drop)} head dropped off`,
      detail:
        groupName(drop.groupId) +
        (drop.pickedUpOn === undefined
          ? ""
          : `, went home ${new Date(drop.pickedUpOn).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`),
    })),
    ...records.breedings
      .filter((row) => live(row) && mineIds.has(row.damId))
      .map((row): TimelineEntry => ({
        id: `breed-${row.id}`,
        date: row.date,
        kind: "breeding",
        title: `${row.method === "AI" ? "A.I." : "Bred"}${row.sireName === undefined ? "" : ` to ${row.sireName}`}`,
        detail: mine.find((animal) => animal.id === row.damId)?.tagNumber,
      })),
    ...records.health
      .filter((row) => live(row) && mineIds.has(row.animalId))
      .map((row): TimelineEntry => ({
        id: `health-${row.id}`,
        date: row.date,
        kind: "health",
        title: row.product ?? row.type.replace(/_/g, " "),
        detail: mine.find((animal) => animal.id === row.animalId)?.tagNumber,
      })),
    ...invoices.map((draft): TimelineEntry => ({
      id: `inv-${draft.id}`,
      date: draft.invoiceDate,
      kind: "invoice",
      title: draft.status === "entered" ? "Invoice entered" : "Invoice draft",
      detail: `$${(draftTotalCents(draft) / 100).toFixed(2)}`,
      source:
        draft.quickbooksNumber === undefined ? undefined : `Invoice ${draft.quickbooksNumber}`,
    })),
  ].sort((a, b) => time(b.date) - time(a.date));

  return {
    herd,
    headHere: present.reduce((sum, drop) => sum + dropHead(drop), 0),
    nextPickUp: pickUps[0],
    toEnterCents: toEnter.reduce((sum, draft) => sum + draftTotalCents(draft), 0),
    toEnterCount: toEnter.length,
    straws: records.semen
      .filter((line) => live(line) && line.ownerContactId === contact.id)
      .reduce((sum, line) => sum + line.strawsOnHand, 0),
    timeline,
  };
}
