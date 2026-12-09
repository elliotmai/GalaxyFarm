import type { Animal, Ulid } from "@galaxy-farm/core";

import type { BreedingRecord, CalvingLike } from "./breeding-record.js";
import { projectedDueDate, serviceGroups } from "./breeding-record.js";
import type { Association, CattleProfile, HornStatus } from "./cattle-profile.js";
import { describeComposition } from "./cattle-profile.js";

/**
 * The herd's papers as one flat row, for the Papers card, the Papers table and
 * the CSV export (docs/herd-records-mapping.md).
 *
 * Pure: the caller resolves names (sire, dam, owner) and the facts that live on
 * other records (a calf's birth weight, her embryo transfer), and this module
 * only shapes them. Customer cattle get exactly the same row; `owner` is simply
 * filled in for them.
 */

export const HORN_LABELS: Readonly<Record<HornStatus, string>> = {
  horned: "Horned",
  scurred: "Scurred",
  polled: "Polled",
  dehorned: "Dehorned",
};

/** The three H/S/P choices the forms offer. `dehorned` stays readable for old rows. */
export const HORN_CHOICES: readonly HornStatus[] = ["horned", "scurred", "polled"];

/** "Horned", "Scurred" or "Polled", spelled out; blank when nobody has said. */
export function hornLabel(status: HornStatus | undefined): string | undefined {
  return status === undefined ? undefined : HORN_LABELS[status];
}

/**
 * The one answer to "horned, scurred or polled?" for an animal.
 *
 * The cattle profile's `hornStatus` is the single source: the editors write
 * only that field. `Animal.horns` is the older kernel field, kept in the database
 * and read here as a fallback for rows that were never given a profile value.
 * The two enums have the same members, so the fallback needs no mapping.
 */
export function hornsOf(
  profile: Pick<CattleProfile, "hornStatus"> | undefined,
  animal: Pick<Animal, "horns">,
): HornStatus | undefined {
  return profile?.hornStatus ?? animal.horns;
}

/** The horns as the papers say them: "Horned", "Scurred", "Polled", or blank. */
export function papersHorns(
  profile: Pick<CattleProfile, "hornStatus"> | undefined,
  animal: Pick<Animal, "horns">,
): string | undefined {
  return hornLabel(hornsOf(profile, animal));
}

/**
 * Registration number for one association, or the first of several when the
 * caller names more than one (ACA is Chianina on the app's registry list and
 * Angus on some older sheets, so the caller decides which to look for).
 */
export function registrationNumberFor(
  profile: Pick<CattleProfile, "registrations"> | undefined,
  associations: readonly Association[],
): string | undefined {
  for (const association of associations) {
    const match = profile?.registrations.find((entry) => entry.association === association);
    if (match !== undefined) return match.regNumber;
  }
  return undefined;
}

/** The registered name on the first paper that carries one. */
export function registeredNameOf(
  profile: Pick<CattleProfile, "registrations"> | undefined,
): string | undefined {
  return profile?.registrations.find((entry) => entry.registeredName !== undefined)?.registeredName;
}

/** A date-only value as YYYY-MM-DD, read in UTC so it never shifts a day. */
export function isoDateUtc(value: Date | undefined): string {
  return value === undefined ? "" : value.toISOString().slice(0, 10);
}

/** "Mar 4, 2019", read in UTC, for a date-only field on screen. */
export function dateLabelUtc(value: Date | undefined): string | undefined {
  if (value === undefined) return undefined;
  return value.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export interface PapersInput {
  readonly animal: Pick<
    Animal,
    "id" | "name" | "tagNumber" | "color" | "dob" | "notes" | "ownership" | "horns"
  >;
  readonly profile: CattleProfile | undefined;
  /** The class word for her: "Cow", "Heifer", "Bull", "Steer", "Calf". */
  readonly classLabel: string;
  readonly sire: string | undefined;
  readonly dam: string | undefined;
  /** Her owner's name, for a customer's cow. Blank for ours. */
  readonly owner: string | undefined;
  /** Birth weight off her calving record, when she was born here. */
  readonly calvingBirthWeightLb?: number | undefined;
  /** The embryo transfer she was born of, when the breeding record says so. */
  readonly embryoTransferOn?: Date | undefined;
}

export interface PapersRecord {
  readonly id: Ulid;
  readonly herdId: string;
  readonly registeredName: string;
  readonly amaa: string;
  readonly aca: string;
  readonly sire: string;
  readonly dam: string;
  readonly embryo: string;
  readonly embryoTransferOn: string;
  readonly breed: string;
  readonly dob: string;
  readonly birthWeightLb: number | undefined;
  readonly color: string;
  readonly sex: string;
  readonly horns: string;
  readonly owner: string;
  readonly comments: string;
}

/** Every association a Chianina/Angus ACA number might be filed under. */
const ACA_ASSOCIATIONS: readonly Association[] = ["Chianina", "Angus"];

export function papersRecord(input: PapersInput): PapersRecord {
  const { animal, profile } = input;
  const embryo =
    profile?.embryo !== undefined
      ? profile.embryo
        ? "Yes"
        : "No"
      : input.embryoTransferOn !== undefined
        ? "Yes"
        : "";
  const birthWeight = input.calvingBirthWeightLb ?? profile?.birthWeightLb;
  return {
    id: animal.id,
    // An untagged cow goes by her name in this column; the Comments column stays her notes only.
    herdId: animal.tagNumber ?? animal.name ?? "",
    registeredName: registeredNameOf(profile) ?? "",
    amaa: registrationNumberFor(profile, ["Maine-Anjou"]) ?? "",
    aca: registrationNumberFor(profile, ACA_ASSOCIATIONS) ?? "",
    sire: input.sire ?? "",
    dam: input.dam ?? "",
    embryo,
    embryoTransferOn: isoDateUtc(input.embryoTransferOn ?? profile?.embryoTransferOn),
    breed:
      profile === undefined || profile.breedComposition.length === 0
        ? ""
        : describeComposition(profile.breedComposition),
    dob: isoDateUtc(animal.dob),
    birthWeightLb: birthWeight,
    color: animal.color ?? profile?.color ?? "",
    sex: input.classLabel,
    horns: papersHorns(profile, animal) ?? "",
    owner: input.owner ?? "",
    comments: animal.notes ?? "",
  };
}

export type PapersSortKey = Exclude<keyof PapersRecord, "id">;

/**
 * Herd IDs sort the way they are read: "2N" before "10N", "603D" before
 * "603E". Blank IDs go last whichever way the column runs.
 */
export function compareHerdIds(left: string, right: string): number {
  if (left === "" && right === "") return 0;
  if (left === "") return 1;
  if (right === "") return -1;
  return left.localeCompare(right, "en-US", { numeric: true, sensitivity: "base" });
}

/** Dates sort as dates, and a blank date sorts last. */
function compareIsoDates(left: string, right: string): number {
  if (left === "" && right === "") return 0;
  if (left === "") return 1;
  if (right === "") return -1;
  return left < right ? -1 : left > right ? 1 : 0;
}

function compareNumbers(left: number | undefined, right: number | undefined): number {
  if (left === undefined && right === undefined) return 0;
  if (left === undefined) return 1;
  if (right === undefined) return -1;
  return left - right;
}

/** Sorts a column; blanks always last. Descending flips only the non-blank order. */
export function comparePapers(
  left: PapersRecord,
  right: PapersRecord,
  key: PapersSortKey,
  direction: "asc" | "desc",
): number {
  let result: number;
  if (key === "herdId") {
    result = compareHerdIds(left.herdId, right.herdId);
  } else if (key === "dob" || key === "embryoTransferOn") {
    result = compareIsoDates(left[key], right[key]);
  } else if (key === "birthWeightLb") {
    result = compareNumbers(left.birthWeightLb, right.birthWeightLb);
  } else {
    const a = left[key];
    const b = right[key];
    if (a === "" && b === "") result = 0;
    else if (a === "") return 1;
    else if (b === "") return -1;
    else result = a.localeCompare(b, "en-US", { numeric: true, sensitivity: "base" });
  }
  if (direction === "desc" && left[key] !== "" && right[key] !== "") return -result;
  return result;
}

/** One CSV cell, quoted when it holds a comma, quote or line break. */
export function csvCell(value: string | number | undefined): string {
  if (value === undefined) return "";
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const PAPERS_CSV_COLUMNS: readonly { key: PapersSortKey; header: string }[] = [
  { key: "herdId", header: "Herd ID" },
  { key: "registeredName", header: "Registered Name" },
  { key: "amaa", header: "AMAA Reg #" },
  { key: "aca", header: "ACA Reg #" },
  { key: "sire", header: "Sire" },
  { key: "dam", header: "Dam" },
  { key: "embryo", header: "Embryo" },
  { key: "embryoTransferOn", header: "Transfer Date" },
  { key: "breed", header: "Breed %" },
  { key: "dob", header: "DOB" },
  { key: "birthWeightLb", header: "BW (lb)" },
  { key: "color", header: "Color" },
  { key: "sex", header: "Sex" },
  { key: "horns", header: "H/S/P" },
  { key: "owner", header: "Owner" },
  { key: "comments", header: "Comments" },
];

/** The whole table as CSV text, header first, rows in the order given. */
export function papersCsv(records: readonly PapersRecord[]): string {
  const header = PAPERS_CSV_COLUMNS.map((column) => csvCell(column.header)).join(",");
  const body = records.map((record) =>
    PAPERS_CSV_COLUMNS.map((column) => csvCell(record[column.key])).join(","),
  );
  return [header, ...body].join("\r\n") + "\r\n";
}

export interface BreedingYearRow {
  /** The year of the attempt's first service, read in UTC. */
  readonly year: number;
  /** Which attempt that year (1 = first service that year). */
  readonly attempt: number;
  readonly aiSire: string;
  readonly aiDate: Date;
  /** Blank when she was bred once. */
  readonly rebreedSire: string;
  readonly rebreedDate: Date | undefined;
  readonly cleanUpSire: string;
  /** Only for an attempt not yet answered by a calving. */
  readonly dueDate: Date | undefined;
  readonly comments: string;
}

export interface BreedingHistoryInput<T extends CalvingLike> {
  readonly damId: Ulid;
  readonly breedings: readonly BreedingRecord[];
  readonly calvings: readonly T[];
  readonly gestationDays: number;
  /** Names the sire of one service, however it was recorded. */
  readonly sireOf: (record: BreedingRecord) => string;
}

/**
 * Her breeding history, one row per attempt, grouped by the year it began.
 *
 * The AI sire is the first service of the attempt; a later service is the
 * rebreed; a natural service after the AI is the clean-up bull. Attempts come
 * from `serviceGroups`, so nothing here is stored twice.
 */
export function breedingHistoryByYear<T extends CalvingLike>(
  input: BreedingHistoryInput<T>,
): BreedingYearRow[] {
  const own = input.breedings.filter((record) => record.damId === input.damId);
  // `serviceGroups` answers newest first; attempts are numbered oldest first.
  const groups = serviceGroups(own, input.calvings).sort(
    (left, right) =>
      (left.services[0]?.date.getTime() ?? 0) - (right.services[0]?.date.getTime() ?? 0),
  );
  const perYear = new Map<number, number>();
  const rows: BreedingYearRow[] = [];
  for (const group of groups) {
    const [first] = group.services;
    if (first === undefined) continue;
    const year = first.date.getUTCFullYear();
    const attempt = (perYear.get(year) ?? 0) + 1;
    perYear.set(year, attempt);
    const services = group.services;
    const ai = services.find((record) => record.method === "AI") ?? first;
    const later = services.filter((record) => record.date.getTime() > ai.date.getTime());
    const rebred = later.length > 0 ? later[later.length - 1] : undefined;
    const cleanUp = later.filter((record) => record.method === "natural").pop();
    rows.push({
      year,
      attempt,
      aiSire: sireCell(ai, input.sireOf),
      aiDate: ai.date,
      rebreedSire: rebred === undefined ? "" : sireCell(rebred, input.sireOf),
      rebreedDate: rebred?.date,
      cleanUpSire: cleanUp === undefined ? "" : sireCell(cleanUp, input.sireOf),
      dueDate:
        group.calving === undefined
          ? projectedDueDate(group.standing, input.gestationDays)
          : undefined,
      comments: services
        .map((record) => record.notes?.trim() ?? "")
        .filter((note) => note !== "")
        .join(" · "),
    });
  }
  return rows;
}

function sireCell(record: BreedingRecord, sireOf: (record: BreedingRecord) => string): string {
  return sireOf(record).trim();
}

/** Structure notes as they read on the page, or nothing when none is set. */
export function structureLines(
  structure: CattleProfile["structure"] | undefined,
): { label: string; value: string }[] {
  if (structure === undefined) return [];
  const lines: { label: string; value: string }[] = [];
  if (structure.highTailHead !== undefined) {
    lines.push({ label: "High tail head", value: structure.highTailHead ? "Yes" : "No" });
  }
  if (structure.calfSize !== undefined && structure.calfSize !== "") {
    lines.push({ label: "Size of calves", value: structure.calfSize });
  }
  if (structure.depth !== undefined && structure.depth !== "") {
    lines.push({ label: "Depth", value: structure.depth });
  }
  if (structure.length !== undefined && structure.length !== "") {
    lines.push({ label: "Length", value: structure.length });
  }
  return lines;
}
