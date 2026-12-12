import type { LocalStoreName } from "@/lib/local/store";

/**
 * What one deleted record is called in Trash: the thing's own name, or what it
 * is and who it is about ("Vaccination for Andromeda, Dec 10"). A row somebody
 * has to decide whether to restore cannot be named after its table.
 */

/** One of each kind that has no name of its own. */
const ONE: Partial<Record<LocalStoreName, string>> = {
  animalNotes: "Note",
  ownershipChanges: "Change of owner",
  cattleProfiles: "Papers",
  breedingRecords: "Breeding",
  calvingRecords: "Calving",
  weightRecords: "Weight",
  healthRecords: "Health record",
  heatRecords: "Heat",
  tankReadings: "Nitrogen reading",
  trainingLogs: "Training note",
  showEntries: "Show entry",
  herdHistoryEvents: "History entry",
  processingRecords: "Processing",
  acquisitionRecords: "Purchase",
  fertilityTests: "Fertility test",
  flushRecords: "Flush",
  feedingPlans: "Feeding plan",
};

/** A day as Trash prints it: "Dec 7", with the year only when it is not this one. */
export function trashDay(date: Date, now: Date): string {
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** Rows a data fix left behind, with a backup table named in the reason. Not for this page. */
export function isBackupRow(record: { readonly deletedReason?: string }): boolean {
  return /\bbak_\w+/.test(record.deletedReason ?? "");
}

export function trashTitle(
  record: {
    readonly name?: string;
    readonly title?: string;
    readonly label?: string;
    readonly tagNumber?: string;
    readonly type?: string;
    readonly date?: Date;
    readonly deletedAt?: Date;
  },
  store: LocalStoreName,
  /** What the store's records are called together ("Egg collections"), the last resort. */
  plural: string,
  /** The animal the record is about, when it is about one. */
  who: string | undefined,
  now: Date,
): string {
  const named = record.name ?? record.title ?? record.label;
  if (named !== undefined && named !== "") return named;
  if (store === "animals" && record.tagNumber !== undefined) return `Tag ${record.tagNumber}`;

  const when = record.date instanceof Date ? `, ${trashDay(record.date, now)}` : "";
  if (who !== undefined && who !== "") {
    if (store === "saleRecords") return `Sale of ${who}${when}`;
    // A treatment is called by its kind: "Vaccination", not "Health record".
    const kind =
      store === "healthRecords" && record.type !== undefined
        ? record.type.charAt(0).toUpperCase() + record.type.slice(1).replaceAll("_", " ")
        : (ONE[store] ?? plural);
    return `${kind} for ${who}${when}`;
  }

  if (when !== "") return `${ONE[store] ?? plural}${when}`;
  return record.deletedAt === undefined
    ? plural
    : `${plural}, deleted ${trashDay(record.deletedAt, now)}`;
}
