"use client";

import { useMemo, useState } from "react";

import {
  animalSchema,
  contactSchema,
  displayName,
  fromDollars,
  ownershipChangeSchema,
  type Animal,
  type Contact,
  type OwnershipChange,
  type Ulid,
} from "@galaxy-farm/core";
import {
  animalsUnderWithdrawal,
  isClearForSale,
  saleRecordSchema,
  type HealthRecord,
  type SaleRecord,
  type TransactionType,
} from "@galaxy-farm/module-cattle";

import {
  existingBuyerNamed,
  isSellable,
  planSale,
  recordSale,
  type Buyer,
} from "@/lib/cattle-sale";
import { todayInput } from "@/lib/date-input";
import { useMutations } from "@/lib/local/mutations";

/** The buyer picker's value for "someone not on file yet". */
export const NEW_BUYER = "__new__";

export interface SaleFormSummary {
  readonly headline: string;
  readonly detail: string;
}

/**
 * The state and the one submit behind "Record a sale", shared by the sales
 * screen and the Log's sale step, so both refuse the same things: a sold
 * animal, a customer's cow, an animal under withdrawal with no reason given.
 */
export function useSaleForm({
  propertyId,
  actorId,
  animals,
  sales,
  health,
  contacts,
  initialAnimalId,
  onSaved,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly animals: readonly Animal[];
  readonly sales: readonly SaleRecord[];
  readonly health: readonly HealthRecord[];
  readonly contacts: readonly Contact[];
  readonly initialAnimalId?: Ulid | undefined;
  readonly onSaved: (summary: SaleFormSummary) => void;
}) {
  const contactApi = useMutations<Contact>(
    "contacts",
    "contacts",
    contactSchema,
    propertyId,
    actorId,
  );
  const saleApi = useMutations<SaleRecord>(
    "saleRecords",
    "saleRecords",
    saleRecordSchema,
    propertyId,
    actorId,
  );
  const moveApi = useMutations<OwnershipChange>(
    "ownershipChanges",
    "ownershipChanges",
    ownershipChangeSchema,
    propertyId,
    actorId,
  );
  const animalApi = useMutations<Animal>("animals", "animals", animalSchema, propertyId, actorId);

  const [animalId, setAnimalId] = useState<string>(initialAnimalId ?? "");
  const [buyerChoice, setBuyerChoice] = useState("");
  const [newBuyerName, setNewBuyerName] = useState("");
  const [price, setPrice] = useState("");
  const [commission, setCommission] = useState("");
  const [type, setType] = useState<TransactionType>("private");
  const [date, setDate] = useState(() => todayInput());
  const [override, setOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const now = new Date();
  const chosen = animals.find((entry) => entry.id === animalId);
  const clear = animalId === "" || isClearForSale(health, animalId as Ulid, now);
  const withdrawal =
    animalId === ""
      ? undefined
      : animalsUnderWithdrawal(health, now).find((entry) => entry.animalId === animalId);
  const blocked = !clear && !(override && overrideReason.trim() !== "");

  const sellable = useMemo(
    () =>
      animals
        .filter((animal) => isSellable(animal))
        .sort((left, right) => displayName(left).localeCompare(displayName(right))),
    [animals],
  );

  const buyers = useMemo(
    () =>
      contacts
        .filter((contact) => contact.deletedAt === undefined)
        .sort((left, right) => left.name.localeCompare(right.name)),
    [contacts],
  );

  function reset() {
    setPrice("");
    setCommission("");
    setOverride(false);
    setOverrideReason("");
    setNewBuyerName("");
    setBuyerChoice("");
  }

  async function submit() {
    setError(undefined);
    if (chosen === undefined) return setError("Choose the animal");
    if (buyerChoice === "") return setError("Choose who bought her, or add a new buyer");

    let buyer: Buyer;
    if (buyerChoice === NEW_BUYER) {
      const name = newBuyerName.trim();
      if (name === "") return setError("Name the buyer");
      const existing = existingBuyerNamed(contacts, name);
      buyer = existing === undefined ? { kind: "new", name } : { kind: "existing", id: existing };
    } else {
      buyer = { kind: "existing", id: buyerChoice as Ulid };
    }

    const dollars = Number(price);
    if (!(dollars > 0)) return setError("Enter the price");

    const plan = planSale({
      animal: chosen,
      animals,
      sales,
      health,
      now: new Date(),
      buyer,
      date: new Date(`${date}T12:00:00`),
      price: fromDollars(dollars),
      type,
      ...(commission === "" ? {} : { commission: fromDollars(Number(commission)) }),
      ...(clear ? {} : { withdrawalReason: overrideReason }),
    });
    if (!plan.ok) return setError(plan.error);

    setBusy(true);
    try {
      const written = await recordSale(plan.draft, {
        contacts: contactApi,
        sales: saleApi,
        moves: moveApi,
        animals: animalApi,
      });
      if (!written.ok) return setError(written.error);

      const who =
        buyer.kind === "new"
          ? buyer.name
          : (contacts.find((contact) => contact.id === buyer.id)?.name ?? "the buyer");
      reset();
      onSaved({
        headline: clear ? "Sale recorded" : "Sale recorded under a withdrawal override",
        detail: `${displayName(chosen)} to ${who}. Her owner is now ${who}.`,
      });
    } finally {
      setBusy(false);
    }
  }

  return {
    animalId,
    setAnimalId,
    chosen,
    sellable,
    clear,
    withdrawal,
    override,
    setOverride,
    overrideReason,
    setOverrideReason,
    buyers,
    buyerChoice,
    setBuyerChoice,
    newBuyerName,
    setNewBuyerName,
    price,
    setPrice,
    commission,
    setCommission,
    type,
    setType,
    date,
    setDate,
    blocked,
    error,
    busy,
    submit,
  };
}

export type SaleForm = ReturnType<typeof useSaleForm>;
