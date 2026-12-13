import { z } from "zod";

import { baseRecordSchema, ulidSchema, type BaseRecord, type Ulid } from "@galaxy-farm/core";

import { calvingFor, type BreedingRecord, type CalvingLike } from "./breeding-record.js";

/**
 * A flush: one donor cow, one day, and the embryos that came of it.
 *
 * Until now a flush lived in a note on a breeding ("flush", "8 frozen"), which
 * loses the two things it is for. An embryo is a calf's pedigree, so the donor
 * and the sire have to be on file where the calving flow can read them. And an
 * embryo is stock: it is frozen, put in a cow, sold or thrown away, and
 * somebody has to be able to say which.
 *
 * Each embryo is a row in a list on the flush, not a record of its own. A
 * flush makes a dozen at most, they are all written down at once from one
 * sheet, and none of them means anything apart from the flush it came out of.
 */

export const EMBRYO_FATES = ["frozen", "transferred", "sold", "discarded"] as const;
export type EmbryoFate = (typeof EMBRYO_FATES)[number];

export interface FlushEmbryo {
  /** Stable for the life of the embryo; a breeding names it by this. */
  readonly id: string;
  /** What is written on the straw or the sheet: "A3". */
  readonly code?: string | undefined;
  /**
   * Where it went, as somebody wrote it down.
   *
   * An embryo put in a cow on file is not marked here: the ET service that
   * names it says so (`BreedingRecord.embryoId`), and that is what is read.
   * `transferred` is for the cow that is not on file, at the ET center or on
   * somebody else's place.
   */
  readonly fate: EmbryoFate;
  /** Frozen: the tank and cane. Transferred: whose cow. Sold: who bought it. */
  readonly where?: string | undefined;
}

export interface FlushRecord extends BaseRecord {
  readonly donorId: Ulid;
  readonly date: Date;
  /** The sire, said the ways a breeding says him, less the straw. */
  readonly bullId?: Ulid | undefined;
  readonly sireExternalId?: Ulid | undefined;
  readonly sireName?: string | undefined;
  /** The vet or embryologist, as written. */
  readonly doneBy?: string | undefined;
  /** Collected and no use: unfertilized or degenerate. Counted, not listed. */
  readonly unusable?: number | undefined;
  readonly embryos: readonly FlushEmbryo[];
  readonly notes?: string | undefined;
}

/** More than any flush makes; a typo in the count should not make 400 rows. */
export const MAX_FLUSH_EMBRYOS = 60;

export const flushEmbryoSchema = z.object({
  id: z.string().min(1).max(40),
  code: z.string().min(1).max(40).optional(),
  fate: z.enum(EMBRYO_FATES),
  where: z.string().min(1).max(200).optional(),
});

export const flushRecordSchema = baseRecordSchema
  .extend({
    donorId: ulidSchema,
    date: z.coerce.date(),
    bullId: ulidSchema.optional(),
    sireExternalId: ulidSchema.optional(),
    sireName: z.string().min(1, "Name the sire, or leave it out").max(160).optional(),
    doneBy: z.string().max(160).optional(),
    unusable: z
      .number()
      .int("Whole embryos only")
      .min(0, "That cannot be less than none")
      .max(200, "That is too many for one flush")
      .optional(),
    embryos: z
      .array(flushEmbryoSchema)
      .max(MAX_FLUSH_EMBRYOS, `A flush holds ${MAX_FLUSH_EMBRYOS} embryos at most`),
    notes: z.string().max(5000).optional(),
  })
  .refine(
    (record) => new Set(record.embryos.map((embryo) => embryo.id)).size === record.embryos.length,
    // A breeding names an embryo by its id, so two alike would share one cow.
    { message: "Two embryos carry the same id", path: ["embryos"] },
  ) as unknown as z.ZodType<FlushRecord>;

/**
 * An embryo as a person names it: its label, or its place in the list when it
 * has none. The form numbers each embryo as it is added, and a bare number
 * reads "Embryo 3", so taking one off never renames the ones after it.
 */
export function embryoLabel(embryo: Pick<FlushEmbryo, "code">, index: number): string {
  const code = embryo.code?.trim();
  if (code === undefined || code === "") return `Embryo ${index + 1}`;
  return /^[0-9]+$/.test(code) ? `Embryo ${code}` : code;
}

/**
 * Every embryo with a label, as a flush is saved. One with none takes its
 * place on the sheet as its number, or the next number free when another
 * embryo already has that one, so no two read alike.
 */
export function numberedEmbryos<E extends Pick<FlushEmbryo, "code">>(embryos: readonly E[]): E[] {
  const used = new Set(embryos.map((embryo) => embryo.code?.trim() ?? "").filter(Boolean));
  let next = nextEmbryoNumber(embryos);
  return embryos.map((embryo, index) => {
    if ((embryo.code?.trim() ?? "") !== "") return embryo;
    const own = String(index + 1);
    const code = used.has(own) ? String(next++) : own;
    used.add(code);
    return { ...embryo, code };
  });
}

/** A label two embryos of one flush share, as it would be read: "2" and "02" differ, "a1" and "A1" do not. */
export function sharedEmbryoLabel(
  embryos: readonly Pick<FlushEmbryo, "code">[],
): string | undefined {
  const seen = new Set<string>();
  for (const embryo of embryos) {
    const code = embryo.code?.trim() ?? "";
    if (code === "") continue;
    const key = code.toLowerCase();
    if (seen.has(key)) return code;
    seen.add(key);
  }
  return undefined;
}

/** The number the next embryo added to a flush takes: one past the highest in use. */
export function nextEmbryoNumber(embryos: readonly Pick<FlushEmbryo, "code">[]): number {
  const numbers = embryos
    .map((embryo) => embryo.code?.trim() ?? "")
    .filter((code) => /^[0-9]+$/.test(code))
    .map(Number);
  return Math.max(embryos.length, ...numbers) + 1;
}

type EmbryoService = Pick<BreedingRecord, "id" | "damId" | "date" | "embryoId">;

/** What became of one embryo, read off the flush and the services together. */
export interface EmbryoStanding<
  S extends EmbryoService = EmbryoService,
  C extends CalvingLike = CalvingLike,
> {
  readonly embryo: FlushEmbryo;
  /** Its place on the flush sheet, from nought. */
  readonly index: number;
  /** `transferred` whenever a service on file put it in a cow, whatever was typed. */
  readonly fate: EmbryoFate;
  /** The ET service that put it in a cow on file. */
  readonly service?: S | undefined;
  /** The calving that service came to. */
  readonly calving?: C | undefined;
}

/**
 * Every embryo of a flush and where it stands.
 *
 * The service wins over the typed fate. An embryo somebody marked frozen in
 * March and put in a cow in May is in the cow, and asking them to come back
 * and change the flush as well is a second place to forget.
 */
export function embryoStandings<S extends EmbryoService, C extends CalvingLike>(
  flush: Pick<FlushRecord, "embryos">,
  breedings: readonly S[],
  calvings: readonly C[] = [],
): EmbryoStanding<S, C>[] {
  return flush.embryos.map((embryo, index) => {
    const service = breedings.find((record) => record.embryoId === embryo.id);
    if (service === undefined) return { embryo, index, fate: embryo.fate };
    return {
      embryo,
      index,
      fate: "transferred" as const,
      service,
      calving: calvingFor(calvings, service),
    };
  });
}

const FATE_WORDS: Readonly<Record<EmbryoFate, string>> = {
  frozen: "frozen",
  transferred: "put in",
  sold: "sold",
  discarded: "discarded",
};

/** How many embryos went each way. */
export function flushCounts(
  flush: Pick<FlushRecord, "embryos">,
  breedings: readonly EmbryoService[],
): Record<EmbryoFate, number> {
  const counts: Record<EmbryoFate, number> = { frozen: 0, transferred: 0, sold: 0, discarded: 0 };
  for (const standing of embryoStandings(flush, breedings)) counts[standing.fate] += 1;
  return counts;
}

/** A flush in a line: "8 embryos: 5 frozen, 2 put in, 1 sold". */
export function flushLine(
  flush: Pick<FlushRecord, "embryos">,
  breedings: readonly EmbryoService[],
): string {
  const total = flush.embryos.length;
  if (total === 0) return "No good embryos";
  const counts = flushCounts(flush, breedings);
  const parts = EMBRYO_FATES.filter((fate) => counts[fate] > 0).map(
    (fate) => `${counts[fate]} ${FATE_WORDS[fate]}`,
  );
  return `${total} embryo${total === 1 ? "" : "s"}: ${parts.join(", ")}`;
}

/** One donor's flushes, most recent first. */
export function flushesFor<T extends Pick<FlushRecord, "donorId" | "date">>(
  flushes: readonly T[],
  donorId: Ulid,
): T[] {
  return flushes
    .filter((flush) => flush.donorId === donorId)
    .sort((left, right) => right.date.getTime() - left.date.getTime());
}

/**
 * A donor's embryos still in the tank: frozen, and in no cow yet.
 *
 * What an ET service is offered. Oldest flush first, the order they would be
 * reached for.
 */
export function embryosInStore<T extends Pick<FlushRecord, "donorId" | "date" | "embryos">>(
  flushes: readonly T[],
  breedings: readonly EmbryoService[],
  donorId: Ulid,
): { readonly flush: T; readonly embryo: FlushEmbryo; readonly index: number }[] {
  return flushesFor(flushes, donorId)
    .reverse()
    .flatMap((flush) =>
      embryoStandings(flush, breedings)
        .filter((standing) => standing.fate === "frozen")
        .map((standing) => ({ flush, embryo: standing.embryo, index: standing.index })),
    );
}

/** The flush an embryo came out of. */
export function flushOfEmbryo<T extends Pick<FlushRecord, "embryos">>(
  flushes: readonly T[],
  embryoId: string,
): T | undefined {
  return flushes.find((flush) => flush.embryos.some((embryo) => embryo.id === embryoId));
}
