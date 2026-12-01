import { z } from "zod";

import { ulidSchema, type Ulid } from "../types/ids.js";
import { baseRecordSchema, type BaseRecord } from "./record.js";

/**
 * A note about one or more animals (Eli, 2026-12-01).
 *
 * Its own record rather than a box on the animal, so a cow keeps a dated
 * history of what was noticed about her, and one note can cover several
 * animals at once ("these four came in thin"). Notes are the farm's unless
 * shared: an owner sees only the ones marked for them.
 */
export interface AnimalNote extends BaseRecord {
  readonly animalIds: readonly Ulid[];
  readonly notedOn: Date;
  readonly body: string;
  /** Who wrote it, when a person signed in did. */
  readonly writtenBy?: Ulid | undefined;
  /** Shown to the animal's owner on their page. Off unless chosen. */
  readonly sharedWithOwner: boolean;
}

export const animalNoteSchema = baseRecordSchema.extend({
  animalIds: z.array(ulidSchema).min(1, "A note is about at least one animal").max(200),
  notedOn: z.coerce.date(),
  body: z.string().trim().min(1, "Write the note").max(5000),
  writtenBy: ulidSchema.optional(),
  sharedWithOwner: z.boolean(),
}) as unknown as z.ZodType<AnimalNote>;

/** One animal's notes, newest first. */
export function notesFor<T extends Pick<AnimalNote, "animalIds" | "notedOn" | "deletedAt">>(
  notes: readonly T[],
  animalId: Ulid,
): T[] {
  return notes
    .filter((note) => note.deletedAt === undefined && note.animalIds.includes(animalId))
    .sort((a, b) => new Date(b.notedOn).getTime() - new Date(a.notedOn).getTime());
}
