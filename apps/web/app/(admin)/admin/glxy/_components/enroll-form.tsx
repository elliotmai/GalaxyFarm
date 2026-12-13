"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import {
  Button,
  Checkbox,
  HALTER_COLORS,
  HalterSwatch,
  Modal,
  SearchSelect,
  Select,
  TextInput,
} from "@galaxy-farm/ui";
import {
  displayNameOr,
  isOnFarm,
  labelerFor,
  type Animal,
  type Contact,
  type Money,
  type Ulid,
} from "@galaxy-farm/core";
import {
  PROGRAM_PACKAGES,
  type ProgramEnrollment,
  type ProgramPackage,
} from "@galaxy-farm/module-business";

import { PACKAGE_LABELS } from "@/lib/glxy";

/**
 * Putting a calf on the program, or changing what was agreed (Eli,
 * 2026-12-01): whose she is, the halter she wears, what she is here for, the
 * days, whether she leads yet, and the two daily rates the bill is built from.
 */

export type EnrollValues = Pick<
  ProgramEnrollment,
  | "animalId"
  | "customerId"
  | "halterColor"
  | "packages"
  | "startDate"
  | "estPickupDate"
  | "walks"
  | "dailyFeedRate"
  | "dailyServiceRate"
>;

const OURS = "ours";

/** "2026-12-01" for a date input, in this device's day. */
export function dateValue(date: Date | undefined): string {
  if (date === undefined) return "";
  const value = new Date(date);
  const m = String(value.getMonth() + 1).padStart(2, "0");
  const d = String(value.getDate()).padStart(2, "0");
  return `${value.getFullYear()}-${m}-${d}`;
}

/** A date input's value as noon that day, so no timezone moves it a day. */
export function fromDateValue(value: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match === null) return undefined;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
}

function dollarsValue(money: Money | undefined): string {
  return money === undefined ? "" : (money.cents / 100).toFixed(2).replace(/\.00$/, "");
}

/** "12.50" as money; blank is no rate yet, and anything else is a mistake. */
function fromDollars(value: string): Money | undefined | "bad" {
  const trimmed = value.trim().replace(/^\$/, "");
  if (trimmed === "") return undefined;
  const dollars = Number(trimmed);
  if (!Number.isFinite(dollars) || dollars < 0) return "bad";
  return { cents: Math.round(dollars * 100) };
}

export function EnrollForm({
  title,
  animals,
  contacts,
  enrolledAnimalIds,
  initial,
  onSave,
  onClose,
}: {
  readonly title: string;
  readonly animals: readonly Animal[];
  readonly contacts: readonly Contact[];
  /** Calves already on the program, so the same one is not put on twice. */
  readonly enrolledAnimalIds: ReadonlySet<Ulid>;
  readonly initial?: ProgramEnrollment | undefined;
  readonly onSave: (values: EnrollValues) => Promise<string | undefined>;
  readonly onClose: () => void;
}) {
  const editing = initial !== undefined;
  const [animalId, setAnimalId] = useState<string>(initial?.animalId ?? "");
  const [owner, setOwner] = useState<string>(initial?.customerId ?? OURS);
  const [halter, setHalter] = useState<string>(initial?.halterColor ?? HALTER_COLORS[0].color);
  const [packages, setPackages] = useState<readonly ProgramPackage[]>(
    initial?.packages ?? ["halter_breaking"],
  );
  const [start, setStart] = useState(dateValue(initial?.startDate ?? new Date()));
  const [pickup, setPickup] = useState(dateValue(initial?.estPickupDate));
  const [walks, setWalks] = useState(initial?.walks !== false);
  const [feed, setFeed] = useState(dollarsValue(initial?.dailyFeedRate));
  const [service, setService] = useState(dollarsValue(initial?.dailyServiceRate));
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  // Why Save is off, said beside it. Only the calf is a hard stop before the
  // form is filled in; every other mistake is still caught on save, as before.
  const blockedBecause =
    !editing && animalId === "" ? "Pick the calf to put her on the program." : undefined;

  const customers = useMemo(
    () =>
      contacts
        .filter((contact) => contact.deletedAt === undefined)
        .filter(
          (contact) => contact.tags.includes("customer") || contact.id === initial?.customerId,
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [contacts, initial?.customerId],
  );

  const label = useMemo(() => labelerFor(contacts), [contacts]);
  const animalOptions = useMemo(
    () =>
      animals
        .filter((animal) => animal.species === "cattle" && animal.deletedAt === undefined)
        .filter((animal) => isOnFarm(animal) || animal.id === initial?.animalId)
        .filter((animal) => !enrolledAnimalIds.has(animal.id) || animal.id === initial?.animalId)
        .map((animal) => ({
          value: animal.id,
          label: animal.ownership === "client" ? label(animal) : displayNameOr(animal, "A calf"),
          group: animal.ownership === "client" ? "Customers' cattle" : "Ours",
        }))
        .sort(
          (a, b) =>
            a.group.localeCompare(b.group) ||
            a.label.localeCompare(b.label, undefined, { numeric: true }),
        ),
    [animals, enrolledAnimalIds, initial?.animalId, label],
  );

  function pickAnimal(id: string) {
    setAnimalId(id);
    // A customer's calf is usually on the program for that customer.
    const animal = animals.find((candidate) => candidate.id === id);
    // The halter she wore last time is the one she wears again.
    if (!editing && animal?.halterColor !== undefined) setHalter(animal.halterColor);
    if (!editing && animal?.ownership === "client" && animal.ownerId !== undefined) {
      if (customers.some((contact) => contact.id === animal.ownerId)) setOwner(animal.ownerId);
    }
  }

  function togglePackage(name: ProgramPackage) {
    setPackages((current) =>
      current.includes(name) ? current.filter((item) => item !== name) : [...current, name],
    );
  }

  async function save() {
    const startDate = fromDateValue(start);
    const pickupDate = pickup === "" ? undefined : fromDateValue(pickup);
    const feedRate = fromDollars(feed);
    const serviceRate = fromDollars(service);
    if (animalId === "") return setError("Pick the calf.");
    if (startDate === undefined) return setError("Say the day she came.");
    if (pickup !== "" && pickupDate === undefined)
      return setError("That pick-up day is not a day.");
    if (pickupDate !== undefined && pickupDate < startDate) {
      return setError("Pick-up is before the day she came.");
    }
    if (packages.length === 0) return setError("Pick at least one thing she is here for.");
    if (feedRate === "bad" || serviceRate === "bad")
      return setError("A rate is dollars, like 12.50.");

    setBusy(true);
    setError(undefined);
    try {
      const failure = await onSave({
        animalId: animalId as Ulid,
        customerId: owner === OURS ? undefined : (owner as Ulid),
        halterColor: halter,
        packages,
        startDate,
        estPickupDate: pickupDate,
        walks,
        dailyFeedRate: feedRate,
        dailyServiceRate: serviceRate,
      });
      if (failure !== undefined) setError(failure);
    } catch {
      setError("That did not save. Check the signal and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={title}
      description="Feed and the service are each billed per day she is here, the day she came included."
      onClose={onClose}
      size="wide"
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          {blockedBecause === undefined ? null : (
            <p className="mr-auto self-center text-sm text-muted">{blockedBecause}</p>
          )}
          <Button
            variant="primary"
            onClick={() => void save()}
            busy={busy}
            disabled={blockedBecause !== undefined}
            why={blockedBecause}
          >
            {editing ? "Save" : "Put her on the program"}
          </Button>
        </div>
      }
    >
      <div className="grid gap-4 md:grid-cols-2">
        <fieldset className="grid gap-4 md:col-span-2 md:grid-cols-2">
          <legend className="mb-2 text-sm font-semibold text-ink">The calf</legend>
          {editing ? null : (
            <div className="flex flex-col gap-1.5 md:col-span-2">
              <SearchSelect
                label="Calf"
                options={animalOptions}
                value={animalId}
                onChange={pickAnimal}
                placeholder="Type a name or tag"
                required
              />
              <p className="text-sm text-muted">
                Not on the list?{" "}
                <Link
                  href="/admin/cattle?add=1"
                  className="font-semibold text-action underline underline-offset-2"
                >
                  Add a new calf first
                </Link>
                .
              </p>
              <p className="text-sm text-muted">
                Only cattle on the farm and not already on a program are listed. A calf that has
                left, or is not born yet, does not appear.
              </p>
            </div>
          )}

          <Select
            label="Whose"
            value={owner}
            onChange={(event) => setOwner(event.target.value)}
            options={[
              { value: OURS, label: "Ours" },
              ...customers.map((contact) => ({ value: contact.id, label: contact.name })),
            ]}
            hint="Owners are the customers in People."
          />
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-semibold text-ink">Halter</legend>
          <div className="flex flex-wrap gap-1.5">
            {HALTER_COLORS.map((entry) => {
              const on = entry.color.toLowerCase() === halter.toLowerCase();
              return (
                <button
                  key={entry.color}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setHalter(entry.color)}
                  className={`inline-flex min-h-target items-center rounded-density border px-2 ${
                    on ? "border-action bg-raised" : "border-rule bg-panel hover:bg-canvas"
                  }`}
                >
                  <HalterSwatch color={entry.color} name={entry.name} showName size="chip" />
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-1 md:col-span-2">
          <legend className="text-sm font-semibold text-ink">Here for</legend>
          <div className="flex flex-wrap gap-x-5">
            {PROGRAM_PACKAGES.map((name) => (
              <Checkbox
                key={name}
                label={PACKAGE_LABELS[name]}
                checked={packages.includes(name)}
                onChange={() => togglePackage(name)}
              />
            ))}
          </div>
        </fieldset>

        <fieldset className="grid gap-4 md:col-span-2 md:grid-cols-2">
          <legend className="mb-2 text-sm font-semibold text-ink">Her days</legend>
          <TextInput
            label="Came on"
            type="date"
            value={start}
            onChange={(event) => setStart(event.target.value)}
            required
          />
          <TextInput
            label="Going home"
            type="date"
            value={pickup}
            onChange={(event) => setPickup(event.target.value)}
            hint="Leave blank until it is agreed."
          />
        </fieldset>

        <fieldset className="grid gap-4 md:col-span-2 md:grid-cols-2">
          <legend className="mb-2 text-sm font-semibold text-ink">Rates per day</legend>
          <TextInput
            label="Feed, per day"
            inputMode="decimal"
            numeric
            value={feed}
            onChange={(event) => setFeed(event.target.value)}
            placeholder="6.00"
            hint="Dollars. Leave blank for our own calves."
          />
          <TextInput
            label="Service, per day"
            inputMode="decimal"
            numeric
            value={service}
            onChange={(event) => setService(event.target.value)}
            placeholder="25.00"
            hint="The price for what she is here for."
          />
        </fieldset>

        <div className="md:col-span-2">
          <Checkbox
            label="Leads to the washrack"
            hint="Untick for a calf that cannot lead yet: she is rinsed tied in the chute."
            checked={walks}
            onChange={(event) => setWalks(event.target.checked)}
          />
        </div>
      </div>

      {error === undefined ? null : (
        <p role="alert" className="mt-3 text-density font-semibold text-danger">
          {error}
        </p>
      )}
    </Modal>
  );
}
