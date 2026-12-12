import {
  herdClash,
  type Animal,
  type Contact,
  type Money,
  type OwnershipChange,
  type Ulid,
  type UsState,
} from "@galaxy-farm/core";
import {
  animalsUnderWithdrawal,
  isClearForSale,
  type HealthRecord,
  type SaleRecord,
  type TransactionType,
} from "@galaxy-farm/module-cattle";

import type { useMutations } from "@/lib/local/mutations";

/**
 * Recording a sale of one of our cattle (spec §5.2, §5.1 ownership).
 *
 * A sale is three facts that have to agree: the sale itself, the animal's
 * status (it is no longer on the place), and who owns her now (the buyer, in
 * a dated ownership change). Writing any one of them alone is how a cow comes
 * to be "In our herd" after she was sold, and how she gets sold twice.
 *
 * So the rules are checked first, in `planSale`, and nothing is written until
 * they all pass. `recordSale` then writes the records in one pass: the buyer
 * (only when a name was typed), the sale, the ownership change, the animal.
 *
 * Only our own cattle are sold here. A customer's cow is her owner's to sell,
 * and her proceeds would otherwise land in our herd net, which does not filter
 * sales by owner. To sell one, move her to us first: that is a dated record.
 */

/** Statuses a cow can be sold from: on the place and not already gone. */
const SELLABLE_STATUSES: readonly Animal["status"][] = ["active", "retired"];

/** Whether this animal can be put up for sale at all, before withdrawal or history. */
export function isSellable(
  animal: Pick<Animal, "species" | "ownership" | "status" | "deletedAt">,
): boolean {
  return (
    animal.deletedAt === undefined &&
    animal.species === "cattle" &&
    animal.ownership === "own" &&
    SELLABLE_STATUSES.includes(animal.status)
  );
}

/** Why a cow cannot be sold, in words for the person choosing her, or undefined when she can. */
export function whyNotSellable(
  animal: Pick<Animal, "species" | "ownership" | "status" | "deletedAt">,
): string | undefined {
  if (animal.species !== "cattle") return "Only cattle are sold here.";
  if (animal.ownership === "client") {
    return "She is a customer's cow. Transfer her to her new owner instead of selling her.";
  }
  if (animal.status === "sold") return "She has already been sold.";
  if (animal.status === "deceased" || animal.status === "processed")
    return "She is no longer alive or on the place.";
  if (animal.status === "departed") return "She has gone home.";
  if (animal.status === "expected") return "She has not arrived yet.";
  if (animal.status === "boarding")
    return "She is a customer's cow. Transfer her to her new owner.";
  if (!SELLABLE_STATUSES.includes(animal.status)) return "She cannot be sold from her status.";
  return undefined;
}

/** Who bought her: a contact already on file, or a name to make one from. */
export type Buyer =
  | { readonly kind: "existing"; readonly id: Ulid }
  | { readonly kind: "new"; readonly name: string };

export interface SaleInput {
  readonly animal: Animal;
  /** Every animal on the place, for the herd-key check on the buyer's herd. */
  readonly animals: readonly Animal[];
  readonly sales: readonly SaleRecord[];
  readonly health: readonly HealthRecord[];
  readonly now: Date;
  readonly buyer: Buyer;
  readonly date: Date;
  readonly price: Money;
  readonly type: TransactionType;
  readonly commission?: Money | undefined;
  /** The state she is going to, kept on the sale (CATTLE-R9). */
  readonly destinationState?: UsState | undefined;
  /**
   * The reason for selling under a withdrawal. Required when she is under one
   * (a bred heifer sold to another producer is legal; the block is a block
   * until somebody says otherwise on the record).
   */
  readonly withdrawalReason?: string | undefined;
}

/** Everything `recordSale` writes, once the checks have passed. */
export interface SaleDraft {
  readonly animal: Animal;
  readonly buyer: Buyer;
  readonly date: Date;
  readonly price: Money;
  readonly type: TransactionType;
  readonly commission?: Money | undefined;
  readonly destinationState?: UsState | undefined;
  readonly notes?: string | undefined;
}

export type PlanResult =
  { readonly ok: true; readonly draft: SaleDraft } | { readonly ok: false; readonly error: string };

export function planSale(input: SaleInput): PlanResult {
  const { animal } = input;

  const why = whyNotSellable(animal);
  if (why !== undefined) return { ok: false, error: why };

  if (input.sales.some((sale) => sale.animalId === animal.id && sale.deletedAt === undefined)) {
    return { ok: false, error: "She already has a sale on record, so she cannot be sold again." };
  }

  let notes: string | undefined;
  if (!isClearForSale(input.health, animal.id, input.now)) {
    const reason = input.withdrawalReason?.trim() ?? "";
    if (reason === "") {
      return {
        ok: false,
        error:
          "She is under withdrawal and is not clear for slaughter. To sell her anyway, tick the override and say why.",
      };
    }
    const clears = animalsUnderWithdrawal(input.health, input.now).find(
      (entry) => entry.animalId === animal.id,
    )?.clearsOn;
    const clearsText =
      clears === undefined
        ? ""
        : ` (clears ${clears.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" })})`;
    // On the record: a year from now the question is "why was she sold on the
    // ninth", and the answer has to be in the sale.
    notes = `Sold under withdrawal${clearsText}. ${reason}`;
  }

  if (input.buyer.kind === "new" && input.buyer.name.trim() === "") {
    return { ok: false, error: "Name the buyer" };
  }

  if (input.buyer.kind === "existing") {
    // The buyer's herd is one herd by the herd key (decision 69). Checked here
    // so a refused herd is a message, not a server rejection after "saved".
    const clash = herdClash(
      { ...animal, ownership: "client", ownerId: input.buyer.id },
      input.animals,
      animal.id,
    );
    if (clash !== undefined) {
      return {
        ok: false,
        error:
          "The buyer already has a cow with the same tag, color and marks. Give one of them marks that tell them apart first.",
      };
    }
  }

  return {
    ok: true,
    draft: {
      animal,
      buyer: input.buyer,
      date: input.date,
      price: input.price,
      type: input.type,
      ...(input.commission === undefined ? {} : { commission: input.commission }),
      ...(input.destinationState === undefined ? {} : { destinationState: input.destinationState }),
      ...(notes === undefined ? {} : { notes }),
    },
  };
}

/**
 * Case-insensitive match on a typed buyer's name, so typing "joplin stockyards"
 * reuses the contact "Joplin Stockyards" instead of making a second one.
 */
export function existingBuyerNamed(
  contacts: readonly Pick<Contact, "id" | "name" | "deletedAt">[],
  name: string,
): Ulid | undefined {
  const wanted = name.trim().toLowerCase();
  if (wanted === "") return undefined;
  const match = contacts.find(
    (contact) => contact.deletedAt === undefined && contact.name.trim().toLowerCase() === wanted,
  );
  return match?.id;
}

/**
 * Written on the change of owner when the cow was retired at the time of sale.
 * A sale does not otherwise keep her status before it, and undoing the sale
 * has to put her back as she was: retired, or active by default.
 */
export const RETIRED_BEFORE_SALE_NOTE = "She was retired before this sale.";

/** Whether an ownership change is the one `recordSale` wrote for this sale. */
function isChangeForSale(move: OwnershipChange, sale: SaleRecord): boolean {
  return (
    move.animalId === sale.animalId &&
    move.reason === "sold" &&
    move.toOwnerId === sale.counterpartyId &&
    move.changedOn.getTime() === sale.date.getTime()
  );
}

export interface SaleUndoPlan {
  /** Her status and owner, put back as they were before the sale. */
  readonly animal?: {
    readonly status: Animal["status"];
    readonly ownership: "own";
    readonly ownerId: undefined;
  };
  /** The change of owner this sale made, to retire (soft delete). */
  readonly retire?: OwnershipChange;
  /** Set when a later change means she is left as she is. Shown to the person. */
  readonly leftAlone?: string;
}

/**
 * What deleting a sale does to the animal. Deleting only the sale would leave a
 * sold cow owned by a buyer who has no sale on record. So the status and owner
 * go back, and the change of owner is retired, but only when nothing later has
 * changed her. If something has (another change of owner, a new status), that
 * later fact is the truth and is left alone.
 */
export function planSaleUndo(input: {
  readonly sale: SaleRecord;
  readonly animal: Animal | undefined;
  readonly moves: readonly OwnershipChange[];
}): SaleUndoPlan {
  const { sale, animal } = input;
  if (animal === undefined) return {};

  const live = input.moves.filter(
    (move) => move.animalId === sale.animalId && move.deletedAt === undefined,
  );
  const match = live.find((move) => isChangeForSale(move, sale));
  const latest = [...live].sort((a, b) => b.changedOn.getTime() - a.changedOn.getTime())[0];

  const stillAsSold =
    animal.status === "sold" &&
    animal.ownership === "client" &&
    animal.ownerId === sale.counterpartyId;
  const nothingLater = latest === undefined || latest.id === match?.id;

  if (!stillAsSold || !nothingLater) {
    return {
      leftAlone: "She has changed since this sale, so her status and owner were left as they are.",
    };
  }

  const wasRetired = match?.notes === RETIRED_BEFORE_SALE_NOTE;
  return {
    animal: { status: wasRetired ? "retired" : "active", ownership: "own", ownerId: undefined },
    ...(match === undefined ? {} : { retire: match }),
  };
}

export type SaleRedoPlan =
  | {
      readonly ok: true;
      /** Her status and owner, as the sale set them. */
      readonly animal: {
        readonly status: "sold";
        readonly ownership: "client";
        readonly ownerId: Ulid;
      };
      /** The change of owner the deletion retired, to bring back. */
      readonly restoreMove: OwnershipChange;
    }
  | { readonly ok: false; readonly error: string };

/**
 * Whether a sale can come back from Trash. Restoring it is the same three facts
 * as recording it, so the same guards apply to the present, not to the past:
 * she must still be sellable, the buyer must still be on file, and no later
 * change of owner may be standing. Anything else would overwrite a later fact.
 */
export function planSaleRedo(input: {
  readonly sale: SaleRecord;
  readonly animal: Animal | undefined;
  readonly animals: readonly Animal[];
  readonly moves: readonly OwnershipChange[];
  readonly sales: readonly SaleRecord[];
  readonly contacts: readonly Contact[];
}): SaleRedoPlan {
  const { sale, animal } = input;
  const refuse = (error: string): SaleRedoPlan => ({ ok: false, error });

  if (animal === undefined || animal.deletedAt !== undefined) {
    return refuse("Her record is in Trash too. Restore her first.");
  }
  const why = whyNotSellable(animal);
  if (why !== undefined) {
    return refuse(`She has changed since this sale, so it cannot come back. ${why}`);
  }
  if (
    input.sales.some(
      (other) =>
        other.id !== sale.id && other.animalId === sale.animalId && other.deletedAt === undefined,
    )
  ) {
    return refuse("She has another sale on record, so this one cannot come back.");
  }

  const buyer = input.contacts.find((contact) => contact.id === sale.counterpartyId);
  if (buyer === undefined || buyer.deletedAt !== undefined) {
    return refuse("The buyer is in Trash. Restore them first.");
  }
  const clash = herdClash(
    { ...animal, ownership: "client", ownerId: buyer.id },
    input.animals,
    animal.id,
  );
  if (clash !== undefined) {
    return refuse(
      "The buyer now has a cow with the same tag, color and marks, so this sale cannot come back.",
    );
  }

  const live = input.moves.filter(
    (move) => move.animalId === sale.animalId && move.deletedAt === undefined,
  );
  if (live.some((move) => move.changedOn.getTime() > sale.date.getTime())) {
    return refuse("She has a later change of owner, so this sale cannot come back.");
  }

  const restoreMove = input.moves
    .filter((move) => move.deletedAt !== undefined && isChangeForSale(move, sale))
    .sort((a, b) => (b.deletedAt?.getTime() ?? 0) - (a.deletedAt?.getTime() ?? 0))[0];
  if (restoreMove === undefined) {
    return refuse("The change of owner for this sale is gone, so the sale cannot come back.");
  }

  return {
    ok: true,
    animal: { status: "sold", ownership: "client", ownerId: buyer.id },
    restoreMove,
  };
}

type Contacts = ReturnType<typeof useMutations<Contact>>;
type Sales = ReturnType<typeof useMutations<SaleRecord>>;
type Moves = ReturnType<typeof useMutations<OwnershipChange>>;
type Animals = ReturnType<typeof useMutations<Animal>>;

export interface SaleWriters {
  readonly contacts: Pick<Contacts, "create">;
  readonly sales: Pick<Sales, "create">;
  readonly moves: Pick<Moves, "create">;
  readonly animals: Pick<Animals, "update">;
}

export type RecordSaleResult =
  { readonly ok: true; readonly buyerId: Ulid } | { readonly ok: false; readonly error: string };

/**
 * Write a planned sale: the buyer (if new), the sale, the ownership change and
 * the animal's status and owner, in that order. A failure names the step, and
 * the steps before it stay written (the buyer contact, if one was made).
 */
export async function recordSale(
  draft: SaleDraft,
  writers: SaleWriters,
): Promise<RecordSaleResult> {
  let buyerId: Ulid;
  if (draft.buyer.kind === "new") {
    const made = await writers.contacts.create({
      name: draft.buyer.name.trim(),
      tags: ["buyer"],
      phones: [],
      emails: [],
    } as never);
    if (!made.ok) return { ok: false, error: "The buyer could not be saved." };
    buyerId = made.value.id;
  } else {
    buyerId = draft.buyer.id;
  }

  const sale = await writers.sales.create({
    animalId: draft.animal.id,
    counterpartyId: buyerId,
    date: draft.date,
    price: draft.price,
    type: draft.type,
    ...(draft.commission === undefined ? {} : { commission: draft.commission }),
    ...(draft.destinationState === undefined ? {} : { destinationState: draft.destinationState }),
    ...(draft.notes === undefined ? {} : { notes: draft.notes }),
  } as never);
  if (!sale.ok) return { ok: false, error: "The sale could not be saved." };

  const move = await writers.moves.create({
    animalId: draft.animal.id,
    // Ours until now: a sellable cow has no customer owner (see `isSellable`).
    fromOwnerId: undefined,
    toOwnerId: buyerId,
    changedOn: draft.date,
    reason: "sold",
    ...(draft.animal.status === "retired" ? { notes: RETIRED_BEFORE_SALE_NOTE } : {}),
  } as never);
  if (!move.ok)
    return { ok: false, error: "The sale is saved, but the change of owner could not be." };

  const animal = await writers.animals.update(draft.animal.id, {
    status: "sold",
    ownership: "client",
    ownerId: buyerId,
  });
  if (!animal.ok)
    return { ok: false, error: "The sale and owner are saved, but her status could not be." };

  return { ok: true, buyerId };
}
