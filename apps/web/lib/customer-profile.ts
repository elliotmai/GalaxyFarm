import type { Animal, Contact, Ulid } from "@galaxy-farm/core";
import {
  cowsStillHere,
  calfIdsOf,
  calvesAtSide,
  type CalvingRecord,
  cowPickedUpOn,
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
import { toDateInput } from "@/lib/date-input";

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
  /**
   * Went home: sold, died or left, per the records. `wentHome` is the day of
   * the pick-up that took her (or her calf) home, when one is on file.
   */
  | {
      readonly kind: "gone";
      readonly lastHere?: Date | undefined;
      readonly wentHome?: Date | undefined;
    };

/** One breeding of one cow: when, to which bull, and where we read it. */
export interface CowBreeding {
  readonly id: string;
  readonly date: Date;
  readonly bull?: string | undefined;
  /** "Invoice 97" for a breeding read from QuickBooks; absent when logged here. */
  readonly source?: string | undefined;
  readonly uncertain?: boolean | undefined;
  /** The heat-synch drugs given for this breeding, read off the same invoice. */
  readonly steps: readonly BreedingStep[];
}

/** One step before the A.I.: a CIDR, Lutalyse or Cystorelin. */
export interface BreedingStep {
  readonly drug: string;
  readonly date?: Date | undefined;
  readonly uncertain?: boolean | undefined;
}

export interface HerdMember {
  readonly animal: Animal;
  readonly where: Where;
  /** Newest first. */
  readonly breedings: readonly CowBreeding[];
}

export interface TimelineEntry {
  readonly id: string;
  readonly date: Date;
  readonly kind: "visit" | "breeding" | "health" | "invoice" | "semen";
  /** The reader of the invoice was not sure; the screen says "check". */
  readonly uncertain?: boolean | undefined;
  readonly title: string;
  readonly detail?: string | undefined;
  /** Where an entry came from when it was not typed in here, e.g. "Invoice 1042". */
  readonly source?: string | undefined;
}

export interface CustomerProfile {
  readonly herd: readonly HerdMember[];
  /**
   * Head here now: their cows here, and the calves at side of a cow that is
   * here (a calf is here exactly when its dam is). Always `calvesHere` of it.
   */
  readonly headHere: number;
  /** The calves here now, counted within `headHere`. */
  readonly calvesHere: number;
  readonly nextPickUp?: Date | undefined;
  readonly toEnterCents: number;
  readonly toEnterCount: number;
  readonly straws: number;
  /** Their straws in our tank, most on hand first. */
  readonly semen: readonly SemenInventory[];
  readonly timeline: readonly TimelineEntry[];
  /** Things the QuickBooks import could not settle about this customer. */
  readonly reviews: readonly HistoryReviewItem[];
}

export interface CustomerRecords {
  readonly animals: readonly Animal[];
  readonly dropOffs: readonly GroupDropOff[];
  /** Calvings, so a calf born through the calving flow is known to be at side. */
  readonly calvings?: readonly Pick<CalvingRecord, "damId" | "calfAnimalId" | "twin">[] | undefined;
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

  // Steps and treatments the import tied to a cow (Cystorelin, Lutalyse and
  // CIDR before an A.I.). The loose "shot" line each came from is dropped so
  // nothing shows twice.
  const tiedSources = new Set(
    theirHistory
      .filter((event) => event.kind === "breeding_step" || event.kind === "treatment")
      .map((event) => text(event.details["source_event_id"]))
      .filter((id) => id !== undefined),
  );

  // The day each cow went home on a pick-up: her own drop-off's, or her calf's
  // (a calf at side is on the drop-off's plan, not among its cows).
  const wentHomeOf = new Map<string, Date>();
  for (const drop of drops) {
    // Each cow's own day (Eli, 2026-12-07); a calf goes home the day her dam does.
    const calves = calvesAtSide(drop);
    for (const id of drop.animalIds) {
      const went = cowPickedUpOn(drop, id);
      if (went === undefined) continue;
      const calf = calves.get(id);
      for (const who of calf === undefined ? [id] : [id, calf]) {
        const held = wentHomeOf.get(who);
        if (held === undefined || time(held) < time(went)) wentHomeOf.set(who, went);
      }
    }
  }

  // A calf at side is shown with her dam (its "Here now" follows hers), not as a
  // head of its own in the herd. Known from the drop-off plans and from calvings.
  // A cow booked on a drop-off in her own right is never a calf at side, even
  // if a plan names her as one by mistake (106J, 2026-12-16): she'd vanish.
  const booked = new Set<Ulid>(drops.flatMap((drop) => drop.animalIds));
  const atSide = new Set<Ulid>();
  for (const drop of drops) {
    for (const plan of drop.cows ?? []) {
      if (plan.calfId !== undefined && !booked.has(plan.calfId)) atSide.add(plan.calfId);
    }
  }
  for (const calving of records.calvings ?? []) {
    if (!mineIds.has(calving.damId)) continue;
    for (const calfId of calfIdsOf(calving)) atSide.add(calfId);
  }

  // Which cow each calf at side is with, from the drop-off plans and the calvings.
  const damOf = new Map<Ulid, Ulid>();
  for (const drop of drops) {
    for (const [dam, calf] of calvesAtSide(drop)) damOf.set(calf, dam);
  }
  for (const calving of records.calvings ?? []) {
    if (!mineIds.has(calving.damId)) continue;
    for (const calfId of calfIdsOf(calving)) damOf.set(calfId, calving.damId);
  }

  const herd: HerdMember[] = mine
    .filter((animal) => !atSide.has(animal.id))
    .map((animal) => {
      const here = drops.find(
        (drop) => isHere(drop, now) && cowsStillHere(drop).includes(animal.id),
      );
      const breedings = breedingsOf(animal.id, theirHistory, records.breedings);
      if (here !== undefined) {
        return {
          animal,
          breedings,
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
        breedings,
        where:
          animal.status === "departed"
            ? { kind: "gone", lastHere: seen, wentHome: wentHomeOf.get(animal.id) }
            : { kind: "home", lastHere: seen },
      };
    });

  const present = drops.filter((drop) => isHere(drop, now));
  const pickUps = present
    .map((drop) => drop.pickUpOn)
    .filter((date): date is Date => date !== undefined)
    .sort((a, b) => time(a) - time(b));

  const invoices = records.invoices.filter((draft) => live(draft) && draft.ownerId === contact.id);
  const toEnter = invoices.filter((draft) => draft.status !== "entered");

  // An empty line (no straws left) is not in our tank, so it is not counted.
  const ownSemen = records.semen
    .filter((line) => live(line) && line.ownerContactId === contact.id && line.strawsOnHand > 0)
    .sort((a, b) => b.strawsOnHand - a.strawsOnHand || a.sireName.localeCompare(b.sireName));

  const loggedDays = new Set(
    records.breedings
      .filter((row) => live(row) && mineIds.has(row.damId))
      .map((row) => `${row.damId}|${dayKey(row.date)}`),
  );

  const timeline: TimelineEntry[] = [
    ...theirHistory
      .filter((event) => !(event.kind === "shot" && tiedSources.has(event.id)))
      .filter(
        (event) =>
          !(
            event.kind === "ai" &&
            event.animalId !== undefined &&
            isLogged(loggedDays, event.animalId, event.eventDate ?? event.invoiceDate)
          ),
      )
      .map((event) => historyEntry(event, mine)),
    ...drops.map((drop): TimelineEntry => ({
      id: `drop-${drop.id}`,
      date: drop.droppedOffOn,
      kind: "visit",
      title: `${dropHead(drop)} head dropped off`,
      detail:
        groupName(drop.groupId) +
        (drop.pickedUpOn === undefined
          ? ""
          : `, went home ${new Date(drop.pickedUpOn).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`),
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

  // Only the cows the herd list shows as here, and the calves with them, so the
  // list, the tile and the customers' line cannot disagree.
  const herdHere = new Set(
    herd.filter((member) => member.where.kind === "here").map((member) => member.animal.id),
  );
  const calvesHere = [...damOf].filter(([, dam]) => herdHere.has(dam)).length;
  return {
    herd,
    headHere: herdHere.size + calvesHere,
    calvesHere,
    nextPickUp: pickUps[0],
    toEnterCents: toEnter.reduce((sum, draft) => sum + draftTotalCents(draft), 0),
    toEnterCount: toEnter.length,
    straws: ownSemen.reduce((sum, line) => sum + line.strawsOnHand, 0),
    semen: ownSemen,
    timeline,
    reviews: (records.reviews ?? []).filter(
      (item) => live(item) && item.ownerId === contact.id && item.resolvedAt === undefined,
    ),
  };
}

/** "6 head here (2 calves)", the same words on the customers list and the customer page. */
export function headHereWords(profile: Pick<CustomerProfile, "headHere" | "calvesHere">): string {
  const calves = profile.calvesHere;
  return calves === 0
    ? `${profile.headHere} head here`
    : `${profile.headHere} head here (${calves} ${calves === 1 ? "calf" : "calves"})`;
}

/** The drugs of a heat-synch protocol: part of breeding, not a health event. */
const BREEDING_DRUGS = /^(lutalyse|cystorelin|cidr)/i;

/**
 * The calendar day a breeding happened on. A bare date (an invoice's) arrives
 * as midnight UTC and already names its day; anything with a time of day is
 * read on the farm's clock, so an evening entry is not counted as tomorrow's.
 */
const dayKey = (date: Date) => {
  const value = new Date(date);
  const bare = value.getTime() % 86_400_000 === 0;
  return bare ? value.toISOString().slice(0, 10) : toDateInput(value);
};

/**
 * Is a breeding already logged for this cow on that day, or the day either
 * side? QuickBooks invoices are dated a day off the day the group was bred, so
 * an exact-day match shows the same breeding twice.
 */
const isLogged = (days: ReadonlySet<string>, animalId: Ulid, date: Date) =>
  [-1, 0, 1].some((shift) =>
    days.has(`${animalId}|${dayKey(new Date(new Date(date).getTime() + shift * 86_400_000))}`),
  );

/** "Invoice 97" when an imported breeding record says which invoice it came from. */
function sourceOf(notes: string | undefined): string | undefined {
  const match = /From QuickBooks invoice\s+(\S+)/i.exec(notes ?? "");
  return match?.[1] === undefined ? undefined : `Invoice ${match[1].replace(/[.,;:]+$/, "")}`;
}

/**
 * A cow's breedings: the records (logged here, or imported from an invoice,
 * which say so in their notes), plus any A.I. an invoice named that has no
 * record for the same day. The import writes both for the same breeding, so
 * counting each would show every one twice.
 */
export function breedingsOf(
  animalId: Ulid,
  history: readonly HerdHistoryEvent[],
  logged: readonly BreedingRecord[],
): CowBreeding[] {
  const steps = history
    .filter((event) => event.animalId === animalId && event.kind === "breeding_step")
    .map((event) => ({
      recordId: text(event.details["breeding_record_id"]),
      step: {
        drug: text(event.details["drug"]) ?? "Step",
        date: event.eventDate ?? event.invoiceDate,
        uncertain: event.uncertain,
      } satisfies BreedingStep,
    }));
  /** The steps for one breeding: named by record, else the nearest A.I. within 45 days. */
  const stepsFor = (recordId: string | undefined, date: Date): BreedingStep[] =>
    steps
      .filter((entry) =>
        entry.recordId !== undefined
          ? entry.recordId === recordId
          : Math.abs(time(entry.step.date ?? date) - time(date)) <= 45 * 86_400_000,
      )
      .map((entry) => entry.step)
      .sort((a, b) => time(a.date ?? date) - time(b.date ?? date));
  const records = logged.filter((row) => live(row) && row.damId === animalId);
  const days = new Set(records.map((row) => `${animalId}|${dayKey(row.date)}`));
  return [
    ...records.map((row): CowBreeding => ({
      id: `breed-${row.id}`,
      date: row.date,
      bull: row.sireName,
      source: sourceOf(row.notes),
      steps: stepsFor(row.id, row.date),
    })),
    ...history
      .filter(
        (event) =>
          event.animalId === animalId &&
          event.kind === "ai" &&
          !isLogged(days, animalId, event.eventDate ?? event.invoiceDate),
      )
      .map((event): CowBreeding => ({
        id: `hist-${event.id}`,
        date: event.eventDate ?? event.invoiceDate,
        bull: text(event.details["sire"]),
        source: event.qbDocNumber === undefined ? "QuickBooks" : `Invoice ${event.qbDocNumber}`,
        uncertain: event.uncertain,
        steps: stepsFor(undefined, event.eventDate ?? event.invoiceDate),
      })),
  ].sort((a, b) => time(b.date) - time(a.date));
}

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
const shortDay = (value: unknown): string | undefined => {
  const raw = text(value);
  if (raw === undefined) return undefined;
  const date = new Date(`${raw}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? raw
    : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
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
      return { ...base, kind: "semen", title: "Semen sold", detail: straws };
    }
    case "semen_storage":
      return { ...base, kind: "semen", title: "Semen storage", detail: text(d["period"]) };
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
    case "breeding_step":
      return {
        ...base,
        kind: "breeding",
        title: text(d["drug"]) ?? "Breeding step",
        detail: who,
      };
    case "treatment":
      return {
        ...base,
        kind: "health",
        title: text(d["drug"])?.replace(/^Other:/, "") ?? "Treatment",
        detail: who,
      };
    case "shot":
      return {
        ...base,
        kind: BREEDING_DRUGS.test(text(d["drug"]) ?? "") ? "breeding" : "health",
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
