"use client";

import { useMemo, useState } from "react";
import { useLogDraft } from "@/lib/log-draft";

import { Select, TextInput, toOptions } from "@galaxy-farm/ui";
import { type Ulid, type Unit } from "@galaxy-farm/core";
import {
  drawDose,
  healthRecordSchema,
  HEALTH_RECORD_TYPES,
  isExpired,
  medInventorySchema,
  ROUTES,
  type AdministrationRoute,
  type HealthRecord,
  type HealthRecordType,
  type MedInventory,
} from "@galaxy-farm/module-cattle";

import { isPet } from "@galaxy-farm/module-pets";

import { MoreDisclosure } from "@/app/(admin)/_components/animal-page";
import { DOSE_UNITS } from "@/lib/dose-units";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";

import {
  atNoon,
  DetailsForm,
  errorText,
  forCount,
  todayValue,
  whoLine,
  type DetailsProps,
} from "./log-parts";

import { useAnimalLabel } from "@/lib/local/use-animal-label";
/**
 * A treatment for one animal or a run of them (spec §5.2, issue #17).
 *
 * The same two writes the health screen makes — the health record, and the
 * dose drawn out of the fridge — through the same mutation paths and schemas.
 * A round of blackleg is forty calves and one bottle, so one form writes one
 * record per animal and draws forty doses.
 *
 * Withdrawal days are copied off the product, never linked, for the reason
 * the health screen gives: a label change next year must not move a date
 * somebody has already sold an animal against.
 */

/** How many last-used products are offered as chips above Product. */
const RECENT_PRODUCTS = 5;

function formatDate(value: Date): string {
  return value.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

export function TreatmentDetails({ propertyId, actorId, animals, onSaved }: DetailsProps) {
  const label = useAnimalLabel(propertyId);
  const query = { propertyId };
  const { records } = useRecords<HealthRecord>("healthRecords", query);
  const { records: meds } = useRecords<MedInventory>("medInventory", query);
  // A dog or a cat is not sold for meat (PETS-R8): no withdrawal to ask for
  // or to warn about.
  const allPets = animals.length > 0 && animals.every(isPet);

  const api = useMutations<HealthRecord>(
    "healthRecords",
    "healthRecords",
    healthRecordSchema,
    propertyId,
    actorId,
  );
  const fridge = useMutations<MedInventory>(
    "medInventory",
    "medInventory",
    medInventorySchema,
    propertyId,
    actorId,
  );

  // Defaulting to the last product used, as the health screen does: nearly
  // every treatment here is the same bottle as the one before it.
  const newestFirst = useMemo(
    () => [...records].sort((left, right) => right.date.getTime() - left.date.getTime()),
    [records],
  );
  const lastUsed = newestFirst[0];
  // The products last given, newest first, each named once: the bottles this
  // farm actually reaches for, one tap away.
  const recentProducts = useMemo(() => {
    const seen = new Set<string>();
    const out: { readonly name: string; readonly record: HealthRecord }[] = [];
    for (const record of newestFirst) {
      const name = (record.product ?? "").trim();
      if (name === "" || seen.has(name)) continue;
      seen.add(name);
      out.push({ name, record });
      if (out.length === RECENT_PRODUCTS) break;
    }
    return out;
  }, [newestFirst]);

  const [type, setType] = useState<HealthRecordType>("vaccination");
  const [medId, setMedId] = useState(lastUsed?.medInventoryId ?? "");
  // Not kept across a refresh: the bottle picked with them (`medId`) is not,
  // and a product kept without its bottle would be saved against the wrong one.
  const [product, setProduct] = useState(lastUsed?.product ?? "");
  // The lot is the bottle's, so it starts from the bottle and never from the
  // last treatment: last month's lot on this month's bottle is a wrong record.
  const [lot, setLot] = useState(
    () => meds.find((entry) => entry.id === lastUsed?.medInventoryId)?.lotNumber ?? "",
  );
  const [route, setRoute] = useState<AdministrationRoute>(lastUsed?.route ?? "subcutaneous");
  const [date, setDate] = useState(todayValue);
  const [withdrawal, setWithdrawal] = useState("");
  const [dose, setDose] = useState("");
  const [looseUnit, setLooseUnit] = useState<Unit>("ml");
  const [by, setBy] = useLogDraft("treatment.by", "");
  const [booster, setBooster] = useLogDraft("treatment.booster", "");
  const [notes, setNotes] = useLogDraft("treatment.notes", "");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  // The bottle the person has been warned is out of date. Saving again with the
  // same bottle gives it anyway; choosing another bottle asks again. As on the
  // health screen.
  const [expiredOk, setExpiredOk] = useState<string | undefined>();

  const chosenMed = meds.find((entry) => entry.id === medId);
  // A bottle from the fridge is counted in its own unit; anything else says its own.
  const doseUnit = chosenMed?.onHand.unit ?? looseUnit;
  // A treatment with no product is a row on Health that says nothing.
  const named = product.trim() !== "";

  function chooseMed(id: string) {
    setMedId(id);
    const med = meds.find((entry) => entry.id === id);
    if (med === undefined) return;
    setProduct(med.product);
    setLot(med.lotNumber ?? "");
    if (med.defaultWithdrawalDays !== undefined) setWithdrawal(String(med.defaultWithdrawalDays));
  }

  // A chip fills in what that last treatment used: its product, bottle and route.
  function useRecent(name: string, record: HealthRecord) {
    setProduct(name);
    // A bottle since used up is not in the fridge any more: leave no stale choice behind.
    const med = meds.find((entry) => entry.id === record.medInventoryId);
    setMedId(med?.id ?? "");
    setLot(med?.lotNumber ?? "");
    if (record.route !== undefined) setRoute(record.route);
    if (med?.defaultWithdrawalDays !== undefined) setWithdrawal(String(med.defaultWithdrawalDays));
  }

  // Shown before saving: the clearance date is the point of the record, and a
  // mistyped withdrawal is invisible until somebody tries to sell her.
  const clears =
    allPets || withdrawal === "" || date === ""
      ? undefined
      : new Date(atNoon(date).getTime() + Number(withdrawal) * 86_400_000);

  async function submit() {
    setError(undefined);

    if (chosenMed !== undefined && isExpired(chosenMed, new Date()) && expiredOk !== chosenMed.id) {
      setExpiredOk(chosenMed.id);
      setError(
        `${chosenMed.product} went out of date on ${chosenMed.expiresOn?.toLocaleDateString("en-US")}. Check the bottle; save again to give it anyway.`,
      );
      return;
    }

    /*
     * The whole run's doses are checked before anything is written. `drawDose`
     * refuses to go negative (§4.5 clause 2), and finding out on the
     * thirty-first calf that the bottle ran dry would leave thirty records
     * and a count nobody can trust.
     */
    let drawn: MedInventory | undefined;
    if (chosenMed !== undefined && dose.trim() !== "") {
      const result = drawDose(
        chosenMed,
        { amount: Number(dose) * animals.length, unit: chosenMed.onHand.unit },
        new Date(),
      );
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      drawn = result.item;
    }

    setBusy(true);
    try {
      let saved = 0;
      for (const animal of animals) {
        const result = await api.create({
          animalId: animal.id,
          type,
          date: atNoon(date),
          product: product.trim(),
          lotNumber: lot.trim() === "" ? undefined : lot.trim(),
          medInventoryId: medId === "" ? undefined : (medId as Ulid),
          dose: dose.trim() === "" ? undefined : { amount: Number(dose), unit: doseUnit },
          route,
          administeredBy: by.trim() === "" ? undefined : by.trim(),
          withdrawalDays: allPets || withdrawal === "" ? undefined : Number(withdrawal),
          boosterDueOn: booster === "" ? undefined : atNoon(booster),
          notes: notes.trim() === "" ? undefined : notes.trim(),
        } as never);

        if (!result.ok) {
          // The first record that fails is the same failure for all of them —
          // the fields are shared — so it stops here rather than repeating it.
          setError(
            saved === 0
              ? errorText(result.error)
              : `Saved for ${forCount(saved)}, then: ${errorText(result.error)}`,
          );
          break;
        }
        saved += 1;
      }

      if (drawn !== undefined && chosenMed !== undefined && saved > 0) {
        // Only the doses actually given come off the count.
        const given =
          saved === animals.length
            ? drawn
            : drawDose(
                chosenMed,
                { amount: Number(dose) * saved, unit: chosenMed.onHand.unit },
                new Date(),
              );
        const item = "ok" in given ? (given.ok ? given.item : undefined) : given;
        if (item !== undefined) {
          await fridge.update(item.id, { onHand: item.onHand } as Partial<MedInventory>);
        }
      }

      if (saved < animals.length) return;

      const details = [
        allPets
          ? undefined
          : clears === undefined
            ? "No withdrawal"
            : `Not clear for sale until ${formatDate(clears)}`,
        drawn === undefined
          ? undefined
          : `${drawn.onHand.amount} ${drawn.onHand.unit} of ${drawn.product} left`,
        booster === "" ? undefined : `Booster due ${formatDate(atNoon(booster))}`,
      ].filter((part): part is string => part !== undefined);

      onSaved({
        headline: `Saved for ${forCount(saved)}`,
        ...(details.length === 0 ? {} : { detail: `${details.join(" · ")}.` }),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <DetailsForm
      title="Treatment"
      who={whoLine(animals, label)}
      onSubmit={() => void submit()}
      submitLabel={`Save for ${forCount(animals.length)}`}
      submitDisabled={!named}
      disabledReason="Say what was given, then save."
      busy={busy}
      error={error}
    >
      {recentProducts.length === 0 ? null : (
        <div className="flex flex-col gap-2">
          <p className="gf-label">Last used</p>
          <div role="group" aria-label="Last used products" className="flex flex-wrap gap-2">
            {recentProducts.map(({ name, record }) => {
              const pressed = product.trim() === name;
              return (
                <button
                  key={record.id}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => useRecent(name, record)}
                  className={[
                    "inline-flex min-h-target items-center rounded-density border px-3 text-sm font-medium",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action",
                    pressed
                      ? "border-action bg-action text-action-ink"
                      : "border-edge bg-panel text-ink hover:bg-raised",
                  ].join(" ")}
                >
                  {name}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <TextInput
        label="Product"
        required
        hint="What was given: the name on the bottle."
        value={product}
        onChange={(event) => setProduct(event.target.value)}
      />
      <div className="grid grid-cols-2 gap-density">
        <TextInput
          label={chosenMed === undefined ? "Dose, each animal" : `Dose (${doseUnit}, each animal)`}
          type="number"
          inputMode="decimal"
          numeric
          value={dose}
          onChange={(event) => setDose(event.target.value)}
          {...(chosenMed === undefined ? {} : { className: "col-span-2" })}
        />
        {/* Only a loose dose needs its unit asked for; a bottle counts in its own. */}
        {chosenMed === undefined ? (
          <Select
            label="Dose unit"
            value={looseUnit}
            onChange={(event) => setLooseUnit(event.target.value as Unit)}
            options={DOSE_UNITS}
          />
        ) : null}
      </div>
      <TextInput
        label="When"
        type="date"
        value={date}
        onChange={(event) => setDate(event.target.value)}
        required
      />

      {/* The rest is for the record, not for giving the dose. */}
      {/* Opens on a save error, so a field refused down here is not hidden from the person. */}
      <MoreDisclosure label="More details" openWhen={error !== undefined}>
        <Select
          label="From the fridge"
          value={medId}
          onChange={(event) => chooseMed(event.target.value)}
          placeholder="Not from stock"
          options={meds.map((med) => ({
            value: med.id,
            label: `${med.product} · ${med.onHand.amount} ${med.onHand.unit}`,
          }))}
        />
        <TextInput
          label="Lot"
          hint="Off the bottle. A bottle from the fridge fills it in."
          value={lot}
          onChange={(event) => setLot(event.target.value)}
        />
        <Select
          label="Route"
          value={route}
          onChange={(event) => setRoute(event.target.value as AdministrationRoute)}
          options={toOptions(ROUTES)}
        />
        <Select
          label="Type"
          value={type}
          onChange={(event) => setType(event.target.value as HealthRecordType)}
          options={toOptions(HEALTH_RECORD_TYPES)}
        />
        <div className="grid grid-cols-2 gap-density">
          {allPets ? null : (
            <TextInput
              label="Withdrawal (days)"
              hint="Blank means none."
              type="number"
              inputMode="numeric"
              value={withdrawal}
              onChange={(event) => setWithdrawal(event.target.value)}
            />
          )}
          <TextInput
            label="Booster due"
            type="date"
            value={booster}
            onChange={(event) => setBooster(event.target.value)}
          />
        </div>
        <TextInput label="Given by" value={by} onChange={(event) => setBy(event.target.value)} />
        <TextInput label="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
      </MoreDisclosure>

      {allPets && (chosenMed === undefined || dose.trim() === "") ? null : (
        <p
          className={[
            "rounded-density px-3.5 py-2.5 text-sm",
            clears === undefined ? "bg-calm/15 text-calm" : "bg-danger/10 text-danger",
          ].join(" ")}
        >
          {[
            allPets
              ? undefined
              : clears === undefined
                ? "No withdrawal"
                : `Not clear for sale until ${formatDate(clears)}`,
            chosenMed === undefined || dose.trim() === ""
              ? undefined
              : `${Number(dose) * animals.length} ${chosenMed.onHand.unit} of ${chosenMed.onHand.amount} on hand`,
          ]
            .filter((part) => part !== undefined)
            .join(" · ")}
        </p>
      )}
    </DetailsForm>
  );
}
