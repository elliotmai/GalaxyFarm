import type { Animal, Contact, Ulid } from "@galaxy-farm/core";
import {
  dropHead,
  draftTotalCents,
  type BreedingGroup,
  type BreedingRecord,
  type GroupDropOff,
  type GroupInvoice,
  type HealthRecord,
  type HerdHistoryEvent,
  type HistoryReviewItem,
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
  | { readonly kind: "home"; readonly lastHere?: Date | undefined }
  /** Went home for good: sold, died or left, per the records. */
  | { readonly kind: "gone"; readonly lastHere?: Date | undefined };

export interface HerdMember {
  readonly animal: Animal;
  readonly where: Where;
}

export interface TimelineEntry {
  readonly id: string;
  readonly date: Date;
  readonly kind: "visit" | "breeding" | "health" | "invoice";
  /** The reader of the invoice was not sure; the screen says "check". */
  readonly uncertain?: boolean | undefined;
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
  /** Things the QuickBooks import could not settle about this customer. */
  readonly reviews: readonly HistoryReviewItem[];
}

export interface CustomerRecords {
  readonly animals: readonly Animal[];
  readonly dropOffs: readonly GroupDropOff[];
  readonly groups: readonly BreedingGroup[];
  readonly invoices: readonly GroupInvoice[];
  readonly semen: readonly SemenInventory[];
  readonly breedings: readonly BreedingRecord[];
  readonly health: readonly HealthRecord[];
  /** Past invoices read from QuickBooks. Optional: the list screen does not need them. */
  readonly history?: readonly HerdHistoryEvent[] | undefined;
  readonly reviews?: readonly HistoryReviewItem[] | undefined;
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

  const theirHistory = (records.history ?? []).filter(
    (event) => live(event) && event.ownerId === contact.id,
  );

  const herd: HerdMember[] = mine.map((animal) => {
    const here = drops.find((drop) => isHere(drop, now) && drop.animalIds.includes(animal.id));
    if (here !== undefined) {
      return {
        animal,
        where: { kind: "here", groupName: groupName(here.groupId), pickUpOn: here.pickUpOn },
      };
    }
    const seen = [
      ...drops.filter((drop) => drop.animalIds.includes(animal.id)).map((d) => d.droppedOffOn),
      ...theirHistory
        .filter((event) => event.animalId === animal.id)
        .map((event) => event.eventDate ?? event.invoiceDate),
    ].sort((a, b) => time(b) - time(a))[0];
    return {
      animal,
      where: { kind: animal.status === "departed" ? "gone" : "home", lastHere: seen },
    };
  });

  const present = drops.filter((drop) => isHere(drop, now));
  const pickUps = present
    .map((drop) => drop.pickUpOn)
    .filter((date): date is Date => date !== undefined)
    .sort((a, b) => time(a) - time(b));

  const invoices = records.invoices.filter((draft) => live(draft) && draft.ownerId === contact.id);
  const toEnter = invoices.filter((draft) => draft.status !== "entered");

  const timeline: TimelineEntry[] = [
    ...theirHistory.map((event) => historyEntry(event, mine)),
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
    reviews: (records.reviews ?? []).filter(
      (item) => live(item) && item.ownerId === contact.id && item.resolvedAt === undefined,
    ),
  };
}

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
const shortDay = (value: unknown): string | undefined => {
  const raw = text(value);
  if (raw === undefined) return undefined;
  const date = new Date(`${raw}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? raw
    : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};
const joined = (...parts: (string | undefined)[]) =>
  parts.filter((part) => part !== undefined).join(", ") || undefined;

/**
 * One line for an invoice-derived event. Thin on purpose: whatever the line
 * did not say is simply not printed.
 */
function historyEntry(event: HerdHistoryEvent, herd: readonly Animal[]): TimelineEntry {
  const d = event.details;
  const cow = herd.find((animal) => animal.id === event.animalId);
  const who =
    cow === undefined
      ? text(d["animal"])
      : [
          cow.tagColor === undefined
            ? undefined
            : cow.tagColor[0]?.toUpperCase() + cow.tagColor.slice(1),
          cow.tagNumber,
        ]
          .filter(Boolean)
          .join(" ") || cow.name;
  const base = {
    id: `hist-${event.id}`,
    date: event.eventDate ?? event.invoiceDate,
    uncertain: event.uncertain,
    source: event.qbDocNumber === undefined ? "QuickBooks" : `Invoice ${event.qbDocNumber}`,
  } as const;
  switch (event.kind) {
    case "ai":
      return {
        ...base,
        kind: "breeding",
        title: `A.I.${text(d["sire"]) === undefined ? "" : ` to ${text(d["sire"])}`}`,
        detail: who,
      };
    case "not_bred":
      return { ...base, kind: "breeding", title: "Not A.I.'d", detail: who };
    case "semen_sale": {
      const straws = Array.isArray(d["straws"])
        ? (d["straws"] as { sire?: string; count?: number }[])
            .map((line) => `${line.count ?? ""} ${line.sire ?? ""}`.trim())
            .join(", ")
        : undefined;
      return { ...base, kind: "breeding", title: "Semen sold", detail: straws };
    }
    case "semen_storage":
      return { ...base, kind: "breeding", title: "Semen storage", detail: text(d["period"]) };
    case "stay": {
      const head =
        typeof d["head"] === "number" ? `${d["head"]} ${text(d["head_type"]) ?? "head"}` : "Stay";
      const span = [shortDay(d["arrived"]), shortDay(d["picked_up"])].filter(Boolean).join(" to ");
      return {
        ...base,
        date:
          shortDay(d["arrived"]) === undefined
            ? base.date
            : new Date(`${text(d["arrived"])}T12:00:00`),
        kind: "visit",
        title: `${head} stayed`,
        detail: span === "" ? undefined : span,
      };
    }
    case "shot":
      return {
        ...base,
        kind: "health",
        title: text(d["drug"])?.replace(/^Other:/, "") ?? "Shot",
        detail: joined(who, typeof d["head"] === "number" ? `${d["head"]} head` : undefined),
      };
    case "service":
      return {
        ...base,
        kind: "visit",
        title: text(d["what"]) ?? "Service",
        detail: joined(
          typeof d["head"] === "number" ? `${d["head"]} head` : undefined,
          text(d["note"]),
        ),
      };
    default:
      return {
        ...base,
        kind: "visit",
        title: text(d["note"]) ?? "Other charge",
        detail: undefined,
      };
  }
}

/**
 * The name a customer is filed under, for ordering (Eli, 2026-12-05: by last
 * name, A to Z, spelled the QuickBooks way). QuickBooks files people as
 * "Waller, Mike", so the part before the comma wins when the customer came
 * from it; otherwise the contact's own last name, then the last word.
 */
export function lastNameKey(
  contact: Pick<Contact, "name" | "lastName">,
  qbDisplayName?: string | undefined,
): string {
  const fromQb = qbDisplayName?.includes(",") ? qbDisplayName.split(",")[0]?.trim() : undefined;
  if (fromQb !== undefined && fromQb !== "") return fromQb;
  if (contact.lastName !== undefined && contact.lastName !== "") return contact.lastName;
  return contact.name.trim().split(/\s+/).at(-1) ?? contact.name;
}

export function byLastName(
  a: { key: string; name: string },
  b: { key: string; name: string },
): number {
  return (
    a.key.localeCompare(b.key, undefined, { sensitivity: "base" }) ||
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
  );
}
