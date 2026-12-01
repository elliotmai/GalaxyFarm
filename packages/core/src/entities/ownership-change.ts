import { z } from "zod";

import { ulidSchema, type Ulid } from "../types/ids.js";
import { baseRecordSchema, type BaseRecord } from "./record.js";

/**
 * An animal moving from one herd to another (Eli, 2026-12-01).
 *
 * The animal's own `ownerId` says who owns her now. This says who did before
 * and when it changed, so her timeline can read "Waller to Haney, Mar 2027".
 * Breedings, drop-offs and bills already name the owner they were for, so
 * they keep that owner after she moves. A blank owner is the farm itself.
 */
export const OWNERSHIP_CHANGE_REASONS = ["sold", "gifted", "corrected", "other"] as const;
export type OwnershipChangeReason = (typeof OWNERSHIP_CHANGE_REASONS)[number];

export const OWNERSHIP_CHANGE_REASON_LABELS: Readonly<Record<OwnershipChangeReason, string>> = {
  sold: "Sold",
  gifted: "Gifted",
  corrected: "Was in the wrong herd",
  other: "Other",
};

export interface OwnershipChange extends BaseRecord {
  readonly animalId: Ulid;
  /** Blank: she was ours. */
  readonly fromOwnerId?: Ulid | undefined;
  /** Blank: she is ours now. */
  readonly toOwnerId?: Ulid | undefined;
  readonly changedOn: Date;
  readonly reason: OwnershipChangeReason;
  readonly notes?: string | undefined;
}

export const ownershipChangeSchema = baseRecordSchema
  .extend({
    animalId: ulidSchema,
    fromOwnerId: ulidSchema.optional(),
    toOwnerId: ulidSchema.optional(),
    changedOn: z.coerce.date(),
    reason: z.enum(OWNERSHIP_CHANGE_REASONS),
    notes: z.string().max(1000).optional(),
  })
  .refine((change) => change.fromOwnerId !== change.toOwnerId, {
    message: "She already belongs to that owner",
    path: ["toOwnerId"],
  }) as unknown as z.ZodType<OwnershipChange>;
