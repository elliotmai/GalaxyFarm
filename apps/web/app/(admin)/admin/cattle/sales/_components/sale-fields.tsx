"use client";

import {
  AnimalRow,
  Callout,
  Card,
  Checkbox,
  optionLabel,
  Select,
  StatusChip,
  TextInput,
  faceOf,
} from "@galaxy-farm/ui";
import { ownedName, stateName, type Animal } from "@galaxy-farm/core";

import { ownerNamesOf } from "@/lib/cattle-names";
import { contactPickerLabels } from "@/lib/contact-duplicates";
import { STATE_OPTIONS } from "@/lib/state-options";
import { TRANSACTION_TYPES, tripGapLine, type TransactionType } from "@galaxy-farm/module-cattle";

import { NEW_BUYER, type SaleForm } from "./use-sale-form";

/**
 * The fields of "Record a sale", drawn from `useSaleForm`. Used inside the
 * sales screen's side panel and inside the Log's sale step. No <form> here:
 * the host supplies one, so the same fields work in either.
 *
 * The animal is shown as the row it will be (face, name, tag, withdrawal
 * chip) and the card under the buyer says what the sale will change, in the
 * words the code actually does (`recordSale` in lib/cattle-sale.ts).
 */

function formatDate(value: Date | undefined): string {
  return value === undefined
    ? "—"
    : value.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

export function SaleFields({
  form,
  showAnimal = true,
}: {
  readonly form: SaleForm;
  /** Off in the Log, where the animal was chosen on the step before. */
  readonly showAnimal?: boolean;
}) {
  const { chosen, withdrawal, clear, transfer } = form;

  const buyerName =
    form.buyerChoice === NEW_BUYER
      ? form.newBuyerName.trim()
      : (form.buyers.find((contact) => contact.id === form.buyerChoice)?.name ?? "");
  const who = buyerName === "" ? "the buyer" : buyerName;
  // A customer's cow is called by her owner's last name, as on every list (decision 68).
  const ownerNamesFor = (animal: Animal) => {
    const owner = form.buyers.find((contact) => contact.id === animal.ownerId);
    return owner === undefined ? undefined : ownerNamesOf(owner);
  };
  const currentOwner = chosen === undefined ? undefined : ownerNamesFor(chosen)?.last;
  const fromWhom = currentOwner === undefined ? "" : ` from ${currentOwner}`;
  // Two people on file with one name are told apart by a second detail.
  const buyerLabels = contactPickerLabels(form.buyers);

  return (
    <>
      {showAnimal ? (
        <Select
          label="Animal"
          value={form.animalId}
          onChange={(event) => form.setAnimalId(event.target.value)}
          placeholder="Choose an animal"
          hint="Our cattle still here, and a customer's cow still in her herd: she is transferred to her new owner."
          options={form.sellable.map((entry) => ({
            value: entry.id,
            label: ownedName(entry, ownerNamesFor(entry)),
          }))}
          required
        />
      ) : null}

      {chosen === undefined ? null : (
        <AnimalRow
          face={faceOf(chosen, ownedName(chosen, ownerNamesFor(chosen)))}
          title={ownedName(chosen, ownerNamesFor(chosen))}
          sub={chosen.color ?? undefined}
          chip={
            clear ? undefined : (
              <StatusChip
                kind="withheld"
                label={`Withdrawal to ${formatDate(withdrawal?.clearsOn)}`}
              />
            )
          }
        />
      )}

      {clear ? null : (
        <Callout
          tone="danger"
          title={`${chosen === undefined ? "That animal" : ownedName(chosen, ownerNamesFor(chosen))} is under withdrawal${withdrawal === undefined ? "" : ` until ${formatDate(withdrawal.clearsOn)}`}`}
        >
          <div className="flex flex-col gap-density pt-2">
            <p>
              {withdrawal?.product === undefined ? "" : `${withdrawal.product}. `}Not for the food
              chain. A sale to another producer can go ahead, on the record.
            </p>
            <Checkbox
              label="Sell it anyway"
              checked={form.override}
              onChange={(event) => form.setOverride(event.target.checked)}
            />
            {form.override ? (
              <TextInput
                label="Why this is not a slaughter sale"
                value={form.overrideReason}
                onChange={(event) => form.setOverrideReason(event.target.value)}
                required
              />
            ) : null}
          </div>
        </Callout>
      )}

      <Select
        label={transfer ? "New owner" : "Sold to"}
        value={form.buyerChoice}
        onChange={(event) => form.setBuyerChoice(event.target.value)}
        placeholder={transfer ? "Choose the new owner" : "Choose the buyer"}
        hint={
          transfer
            ? "She belongs to the new owner after this. Her past records stay with her."
            : "She belongs to the buyer after this. Her past records stay with us."
        }
        options={[
          ...form.buyers.map((contact) => ({
            value: contact.id,
            label: buyerLabels.get(contact.id) ?? contact.name,
          })),
          { value: NEW_BUYER, label: "Someone new…" },
        ]}
        required
      />
      {form.buyerChoice === NEW_BUYER ? (
        <TextInput
          label="Buyer's name"
          hint="Saved as a buyer in People. A name already on file is used as is."
          value={form.newBuyerName}
          onChange={(event) => form.setNewBuyerName(event.target.value)}
          required
        />
      ) : null}

      {transfer ? null : (
        <>
          <TextInput
            label="Price ($)"
            type="number"
            inputMode="decimal"
            step="0.01"
            value={form.price}
            onChange={(event) => form.setPrice(event.target.value)}
            required
          />
          <Select
            label="How"
            value={form.type}
            onChange={(event) => form.setType(event.target.value as TransactionType)}
            options={TRANSACTION_TYPES.map((value) => ({ value, label: optionLabel(value) }))}
          />
          <TextInput
            label="Commission ($)"
            hint="What the barn took, so the net is what landed."
            type="number"
            inputMode="decimal"
            step="0.01"
            value={form.commission}
            onChange={(event) => form.setCommission(event.target.value)}
          />
          <Select
            label="Going to"
            hint={
              form.homeState === undefined
                ? "The state she is going to. Set the farm's own state in Settings to be told what a sale out of state needs."
                : `The state she is going to. Outside ${stateName(form.homeState)} she needs papers.`
            }
            value={form.destination}
            onChange={(event) => form.setDestination(event.target.value)}
            placeholder="Not set"
            placeholderChoosable
            options={STATE_OPTIONS}
          />
        </>
      )}
      <TextInput
        label={transfer ? "Date of transfer" : "Date"}
        type="date"
        value={form.date}
        onChange={(event) => form.setDate(event.target.value)}
        required
      />

      {form.gaps.length === 0 ? null : (
        <Callout
          tone="danger"
          title={`She is short of papers to go to ${stateName(form.destination)}`}
        >
          <ul className="flex list-disc flex-col gap-1 pl-5 pt-1">
            {form.gaps.map((gap) => (
              <li key={gap.what}>{tripGapLine(gap)}</li>
            ))}
          </ul>
          <p className="pt-2">
            The sale can still be recorded. Add her papers on her page before she is hauled; the
            state she is going to can ask for more, and its vet decides.
          </p>
        </Callout>
      )}

      {chosen === undefined || transfer ? null : (
        <Card title="What this changes" weight="reference">
          <ul className="flex list-disc flex-col gap-1 pl-5 text-ink">
            <li>She is marked sold, and the sale is kept with the price and date.</li>
            <li>
              She moves to {who}&apos;s herd: {who} becomes her owner, and a change of owner is
              logged on the sale date.
            </li>
            {form.buyerChoice === NEW_BUYER && buyerName !== "" ? (
              <li>{buyerName} is saved as a buyer in People.</li>
            ) : null}
            {clear || !form.override ? null : (
              <li>The withdrawal is overridden, and your reason is written on the sale.</li>
            )}
            <li>
              Her past records stay with us. Deleting the sale puts her status and owner back as
              they were.
            </li>
          </ul>
        </Card>
      )}

      {chosen === undefined || !transfer ? null : (
        <Card title="What this changes" weight="reference">
          <ul className="flex list-disc flex-col gap-1 pl-5 text-ink">
            <li>
              She moves{fromWhom} to {who}&apos;s herd on the date above, and a change of owner is
              logged with it.
            </li>
            <li>No sale is recorded: nothing here is money for the farm.</li>
            <li>
              Her past breedings, drop-offs and bills keep the owner they were for. Her status stays
              as it is.
            </li>
          </ul>
        </Card>
      )}
    </>
  );
}
