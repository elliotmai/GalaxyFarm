import { z } from "zod";

import { ulidSchema, type Ulid } from "../types/ids.js";
import { addCalendarDays, startOfDay } from "../value-objects/date-range.js";
import { usStateSchema, type UsState } from "../value-objects/us-state.js";

/**
 * The papers an animal travels on (design requirements 2026-12-10, CATTLE-R9,
 * CATTLE-R31, SHOW-R7, SHOW-R23, X-R10).
 *
 * A health paper is the vet's certificate of veterinary inspection, the CVI:
 * a number, the day it was written, who wrote it, and where she is going. A
 * test (TB, brucellosis, trich) and an entry permit are the same few facts.
 * They sit on the animal, beside her official ID, so a show entry or a sale
 * that leaves the state can say which paper covers it and which is missing.
 *
 * Date fields end in "On" because a date inside a JSON list is put back
 * together by its name on the way in and out of the device.
 */
export const PAPER_KINDS = ["cvi", "tb_test", "brucellosis_test", "trich_test", "permit"] as const;
export type PaperKind = (typeof PAPER_KINDS)[number];

export const PAPER_LABELS: Readonly<Record<PaperKind, string>> = {
  cvi: "Health paper (CVI)",
  tb_test: "TB test",
  brucellosis_test: "Brucellosis test",
  trich_test: "Trich test",
  permit: "Entry permit",
};

/** The same, as they read in the middle of a sentence. */
export const PAPER_NOUNS: Readonly<Record<PaperKind, string>> = {
  cvi: "health paper (CVI)",
  tb_test: "TB test",
  brucellosis_test: "brucellosis test",
  trich_test: "trich test",
  permit: "entry permit",
};

/**
 * How long a health paper is good for when nobody says otherwise: thirty days
 * from the day the vet wrote it. Some states and some shows allow less, which
 * is why the day it runs out is a field and not only this number.
 */
export const CVI_DAYS = 30;

/** Enough for years of shows, and a list that long is a mistake, not a record. */
export const MAX_PAPERS = 80;

export interface AnimalPaper {
  readonly id: Ulid;
  readonly kind: PaperKind;
  /** The certificate, accession or permit number, as printed. */
  readonly number?: string | undefined;
  /** The day it was written, or the day the sample was read. */
  readonly issuedOn: Date;
  /** The last day it is good for. Blank when the paper names no end. */
  readonly expiresOn?: Date | undefined;
  /** The vet who signed it. */
  readonly vet?: string | undefined;
  /** The state it was written for. Blank covers any state. */
  readonly toState?: UsState | undefined;
  readonly notes?: string | undefined;
}

export const animalPaperSchema = z
  .object({
    id: ulidSchema,
    kind: z.enum(PAPER_KINDS),
    number: z.string().trim().min(1).max(60).optional(),
    issuedOn: z.coerce.date(),
    expiresOn: z.coerce.date().optional(),
    vet: z.string().trim().min(1).max(120).optional(),
    toState: usStateSchema.optional(),
    notes: z.string().max(500).optional(),
  })
  .refine((paper) => paper.kind !== "cvi" || paper.number !== undefined, {
    message: "Type the certificate number off the health paper",
    path: ["number"],
  })
  .refine(
    (paper) =>
      paper.expiresOn === undefined || startOfDay(paper.expiresOn) >= startOfDay(paper.issuedOn),
    { message: "It cannot run out before the day it was written", path: ["expiresOn"] },
  );

export const animalPapersSchema = z
  .array(animalPaperSchema)
  .max(MAX_PAPERS, "That is a lot of papers: take off the old ones first")
  .refine((list) => new Set(list.map((paper) => paper.id)).size === list.length, {
    message: "The same paper is listed twice",
  });

/** The day a new paper of this kind runs out unless somebody says otherwise. */
export function defaultExpiry(kind: PaperKind, issuedOn: Date): Date | undefined {
  return kind === "cvi" ? addCalendarDays(issuedOn, CVI_DAYS) : undefined;
}

/**
 * The last day a paper counts: the day written on it, or, for a health paper
 * saved with none, thirty days from its date. A health paper never lasts
 * longer than that, so a blank is not "good for good". A test or a permit
 * with no end has none.
 */
export function paperEnd(
  paper: Pick<AnimalPaper, "kind" | "issuedOn" | "expiresOn">,
): Date | undefined {
  return paper.expiresOn ?? defaultExpiry(paper.kind, paper.issuedOn);
}

/**
 * Whether a paper is good on a day: written on or before it, and not run out.
 * Day against day, so a paper is good through the whole of its last day.
 */
export function paperCovers(
  paper: Pick<AnimalPaper, "kind" | "issuedOn" | "expiresOn">,
  on: Date,
): boolean {
  const day = startOfDay(on);
  if (startOfDay(paper.issuedOn) > day) return false;
  const end = paperEnd(paper);
  return end === undefined || startOfDay(end) >= day;
}

/** The list with this paper added, or changed if it is already there. Newest first. */
export function withPaper(
  papers: readonly AnimalPaper[] | undefined,
  next: AnimalPaper,
): AnimalPaper[] {
  return [...(papers ?? []).filter((paper) => paper.id !== next.id), next].sort(
    (a, b) => new Date(b.issuedOn).getTime() - new Date(a.issuedOn).getTime(),
  );
}

export function withoutPaper(papers: readonly AnimalPaper[] | undefined, id: Ulid): AnimalPaper[] {
  return (papers ?? []).filter((paper) => paper.id !== id);
}
