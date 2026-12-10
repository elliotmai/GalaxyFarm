import {
  herdClash,
  type BaseRecord,
  type Animal,
  type OwnershipChange,
  type OwnershipChangeReason,
  type Ulid,
} from "@galaxy-farm/core";

import { humanizeValidationMessage } from "@/lib/validation-message";
import type { useMutations } from "@/lib/local/mutations";

type Mutations<T extends BaseRecord> = ReturnType<typeof useMutations<T>>;

/** The real cause of a failed save, in plain words (a bad id says the record is damaged). */
function reasonFor(error: {
  readonly kind: string;
  readonly issues?: readonly { readonly message: string }[];
}): string {
  if (error.kind === "validation") {
    return humanizeValidationMessage(error.issues?.[0]?.message ?? "That is not valid.");
  }
  return "The record could not be found. Reload the page and try again.";
}

export type MoveOutcome =
  { readonly ok: true } | { readonly ok: false; readonly clash?: Animal; readonly error: string };

/**
 * Move an animal to another owner's herd, or to ours (Eli, 2026-12-01): a
 * dated ownership change first, then the animal's owner. The herd key is
 * checked against the herd she is going into, so two cows nobody can tell
 * apart never end up in one herd. Shared by her page and her owner's page.
 */
export async function moveToOwner(
  animal: Animal,
  input: {
    readonly toOwnerId: Ulid | undefined;
    readonly changedOn: Date;
    readonly reason: OwnershipChangeReason;
    readonly notes?: string | undefined;
  },
  animals: readonly Animal[],
  mutations: { readonly animals: Mutations<Animal>; readonly moves: Mutations<OwnershipChange> },
): Promise<MoveOutcome> {
  const current = animal.ownership === "client" ? animal.ownerId : undefined;
  const moved = {
    ownership: input.toOwnerId === undefined ? ("own" as const) : ("client" as const),
    ownerId: input.toOwnerId,
  };
  const clash = herdClash({ ...animal, ...moved }, animals, animal.id);
  if (clash !== undefined) {
    return {
      ok: false,
      clash,
      error:
        "is already in that herd with the same tag, color and marks. Give one of them marks that tell them apart first.",
    };
  }
  const move = await mutations.moves.create({
    animalId: animal.id,
    fromOwnerId: current,
    toOwnerId: input.toOwnerId,
    changedOn: input.changedOn,
    reason: input.reason,
    notes: input.notes?.trim() === "" ? undefined : input.notes?.trim(),
  });
  if (!move.ok) {
    return { ok: false, error: `That move could not be saved. ${reasonFor(move.error)}` };
  }
  const result = await mutations.animals.update(animal.id, moved);
  if (!result.ok) {
    return { ok: false, error: `Her owner could not be changed. ${reasonFor(result.error)}` };
  }
  return { ok: true };
}
