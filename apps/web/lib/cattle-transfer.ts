import { herdClash, type Animal, type Contact, type Ulid } from "@galaxy-farm/core";

import { moveToOwner, type MoveOutcome } from "@/app/_components/herd-move";
import type { useMutations } from "@/lib/local/mutations";

import { isSellable } from "./cattle-sale";

/**
 * Transferring a customer's cow (Eli, 2026-12-07).
 *
 * Selling a customer's cow is not a sale of ours: her proceeds would land in
 * our herd. Her owner's cow changes hands instead, the way the Move action on
 * her page already moves her: a dated change of owner, then the new owner.
 * No `SaleRecord` is written, so no price reaches our books.
 */

/** Statuses a customer's cow can be transferred from: still in the herd. */
const TRANSFERABLE_STATUSES: readonly Animal["status"][] = ["active", "retired", "boarding"];

export type SaleKind = "sale" | "transfer";

/**
 * What the sale form does with this cow: `sale` for one of ours that is still
 * here, `transfer` for a customer's cow that is still in her herd, and
 * `undefined` for an animal that can go neither way.
 */
export function saleKind(
  animal: Pick<Animal, "species" | "ownership" | "status" | "deletedAt">,
): SaleKind | undefined {
  if (isSellable(animal)) return "sale";
  if (
    animal.deletedAt === undefined &&
    animal.species === "cattle" &&
    animal.ownership === "client" &&
    TRANSFERABLE_STATUSES.includes(animal.status)
  ) {
    return "transfer";
  }
  return undefined;
}

export type TransferBuyer =
  | { readonly kind: "existing"; readonly id: Ulid }
  | { readonly kind: "new"; readonly name: string };

export interface TransferPlan {
  readonly animal: Animal;
  readonly buyer: TransferBuyer;
  readonly changedOn: Date;
  readonly notes?: string | undefined;
}

/** Checks a transfer before anything is written. Returns the first problem, in words. */
export function planTransfer(input: {
  readonly animal: Animal;
  readonly animals: readonly Animal[];
  readonly buyer: TransferBuyer | undefined;
  readonly changedOn: Date;
  readonly notes?: string | undefined;
}):
  | { readonly ok: true; readonly plan: TransferPlan }
  | { readonly ok: false; readonly error: string } {
  const { animal } = input;
  if (saleKind(animal) !== "transfer") {
    return { ok: false, error: "Only a customer's cow still in her herd is transferred here." };
  }
  if (input.buyer === undefined) return { ok: false, error: "Choose her new owner" };
  if (input.buyer.kind === "new" && input.buyer.name.trim() === "") {
    return { ok: false, error: "Name the new owner" };
  }
  if (input.buyer.kind === "existing" && input.buyer.id === animal.ownerId) {
    return { ok: false, error: "She already belongs to that owner" };
  }
  if (Number.isNaN(input.changedOn.getTime())) return { ok: false, error: "Enter the date" };

  if (input.buyer.kind === "existing") {
    const clash = herdClash(
      { ...animal, ownership: "client", ownerId: input.buyer.id },
      input.animals,
      animal.id,
    );
    if (clash !== undefined) {
      return {
        ok: false,
        error:
          "The new owner already has a cow with the same tag, color and marks. Give one of them marks that tell them apart first.",
      };
    }
  }

  return {
    ok: true,
    plan: {
      animal,
      buyer: input.buyer,
      changedOn: input.changedOn,
      ...(input.notes === undefined || input.notes.trim() === ""
        ? {}
        : { notes: input.notes.trim() }),
    },
  };
}

export interface TransferWriters {
  readonly contacts: ReturnType<typeof useMutations<Contact>>;
  readonly animals: ReturnType<typeof useMutations<Animal>>;
  readonly moves: Parameters<typeof moveToOwner>[3]["moves"];
}

/**
 * Writes the transfer: a new owner contact when one was typed, then the dated
 * change of owner and the animal's owner, through the same `moveToOwner` the
 * Move action uses. The change of owner is what keeps the history.
 */
export async function recordTransfer(
  plan: TransferPlan,
  writers: TransferWriters,
  animals: readonly Animal[],
): Promise<MoveOutcome> {
  let toOwnerId: Ulid;
  if (plan.buyer.kind === "new") {
    const made = await writers.contacts.create({
      name: plan.buyer.name.trim(),
      tags: ["customer"],
      phones: [],
      emails: [],
    } as never);
    if (!made.ok) return { ok: false, error: "The new owner could not be saved." };
    toOwnerId = made.value.id;
  } else {
    toOwnerId = plan.buyer.id;
  }

  return moveToOwner(
    plan.animal,
    {
      toOwnerId,
      changedOn: plan.changedOn,
      reason: "sold",
      ...(plan.notes === undefined ? {} : { notes: plan.notes }),
    },
    animals,
    { animals: writers.animals, moves: writers.moves },
  );
}
