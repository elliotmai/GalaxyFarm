"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import { useState } from "react";

import { Select, TextArea, TextInput, useToast, optionLabel } from "@galaxy-farm/ui";
import { fromDollars, type Contact, type Ulid, type Zone } from "@galaxy-farm/core";
import {
  EQUIPMENT_CATEGORIES,
  EQUIPMENT_STATUSES,
  equipmentSchema,
  openRepairsOf,
  repairDownReason,
  type Equipment,
  type MaintenanceLog,
  type EquipmentCategory,
  type EquipmentStatus,
} from "@galaxy-farm/module-equipment";

import { toDateInput } from "@/lib/date-input";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";

import { KitFormPanel as FormPanel } from "./kit-controls";

/**
 * What a machine is — name, make, serial, what it cost — in a side panel.
 *
 * One panel for adding a machine and for editing one, opened from the fleet's
 * add button, a fleet row's pencil, and the machine page's Edit. It used to be
 * three: a create form inline in the fleet screen, a status-and-delete panel
 * on the fleet row, and this edit form on the machine page — so renaming a
 * machine from the fleet meant opening its page first, and deleting one from
 * its own page was not possible at all.
 *
 * Its draft lives here rather than in the screen that opens it, so typing in a
 * field re-renders the panel and nothing behind it: the fleet recomputing what
 * is due on every keystroke was the slowest thing about adding a machine.
 *
 * Only the name is required. The serial, the price and the notes are what a
 * parts counter or a buyer asks for, and none of them should stand between
 * somebody and writing down that the place has a new trailer.
 */
export function MachineForm({
  machine,
  propertyId,
  actorId,
  onClose,
  onDelete,
  onCreated,
}: {
  /** Absent to add a machine. */
  readonly machine?: Equipment | undefined;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly onClose: () => void;
  /** Present when editing: closes the panel and asks to delete. */
  readonly onDelete?: (() => void) | undefined;
  /** After a new machine is written — the fleet uses it to offer the way in. */
  readonly onCreated?: ((created: Equipment) => void) | undefined;
}) {
  const api = useMutations<Equipment>(
    "equipment",
    "equipment",
    equipmentSchema,
    propertyId,
    actorId,
  );
  const { show } = useToast();

  const [name, setName] = useState(machine?.name ?? "");
  const [category, setCategory] = useState<EquipmentCategory>(machine?.category ?? "implement");
  const [status, setStatus] = useState<EquipmentStatus>(machine?.status ?? "in_service");
  const [make, setMake] = useState(machine?.make ?? "");
  const [model, setModel] = useState(machine?.model ?? "");
  const [year, setYear] = useState(machine?.year === undefined ? "" : String(machine.year));
  const [vin, setVin] = useState(machine?.vin ?? "");
  const [purchasedOn, setPurchasedOn] = useState(toDateInput(machine?.purchasedOn));
  const [price, setPrice] = useState(
    machine?.purchasePrice === undefined ? "" : (machine.purchasePrice.cents / 100).toFixed(2),
  );
  const [registration, setRegistration] = useState(toDateInput(machine?.registrationExpiresOn));
  const [insurance, setInsurance] = useState(toDateInput(machine?.insuranceExpiresOn));
  const [notes, setNotes] = useState(machine?.notes ?? "");
  const [downReason, setDownReason] = useState(machine?.downReason ?? "");
  const [dealerId, setDealerId] = useState<string>(machine?.dealerId ?? "");
  const [mechanicId, setMechanicId] = useState<string>(machine?.mechanicId ?? "");
  const [zoneId, setZoneId] = useState<string>(machine?.zoneId ?? "");
  const [checklist, setChecklist] = useState((machine?.checklist ?? []).join("\n"));
  const { records: contacts } = useRecords<Contact>("contacts", { propertyId });
  const { records: zones } = useRecords<Zone>("zones", { propertyId });
  const { records: logs } = useRecords<MaintenanceLog>("maintenanceLogs", { propertyId });
  const openRepairs = machine === undefined ? [] : openRepairsOf(logs, machine.id);
  const stillOpen = openRepairs.length;
  // Contacts tagged for the job, plus whoever is already picked, so an
  // untagged pick still shows its name rather than a blank select.
  const tagged = (tag: "dealer" | "mechanic", picked: string) =>
    contacts
      .filter((contact) => contact.tags.includes(tag) || contact.id === picked)
      .sort((left, right) => left.name.localeCompare(right.name))
      .map((contact) => ({ value: contact.id, label: contact.name }));
  const dealers = tagged("dealer", dealerId);
  const mechanics = tagged("mechanic", mechanicId);
  // Where handling gear stands: the working pens, the tub and chute among them.
  const stands = zones
    .filter((zone) => zone.active && (zone.type === "working_facility" || zone.id === zoneId))
    .sort((left, right) => left.name.localeCompare(right.name))
    .map((zone) => ({ value: zone.id, label: zone.name }));
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    // Said here, by line, rather than as the schema's count of items.
    const items = checklist
      .split("\n")
      .map((item) => item.trim())
      .filter((item) => item !== "");
    const long = items.find((item) => item.length > 160);
    if (items.length > 40) {
      setError(`The pre-use check has ${items.length} lines. Keep it to 40 or fewer.`);
      return;
    }
    if (long !== undefined) {
      setError(
        `Shorten this pre-use check line to 160 characters or fewer: "${long.slice(0, 40)}…"`,
      );
      return;
    }
    setBusy(true);

    try {
      const payload = {
        name: name.trim(),
        category,
        status,
        make: make.trim() === "" ? undefined : make.trim(),
        model: model.trim() === "" ? undefined : model.trim(),
        year: year === "" ? undefined : Number(year),
        vin: vin.trim() === "" ? undefined : vin.trim(),
        purchasedOn: purchasedOn === "" ? undefined : new Date(`${purchasedOn}T12:00:00`),
        // Blank is "not recorded", not a machine that cost nothing.
        purchasePrice: price.trim() === "" ? undefined : fromDollars(Number(price)),
        // Blank is "no date on record", which is also how one is taken off.
        registrationExpiresOn:
          registration === "" ? undefined : new Date(`${registration}T12:00:00`),
        insuranceExpiresOn: insurance === "" ? undefined : new Date(`${insurance}T12:00:00`),
        notes: notes.trim() === "" ? undefined : notes.trim(),
        // Said only while it is down; back in service clears it. Left blank with
        // repairs open, it is those repairs, so fixing them still brings it back.
        downReason:
          status !== "down"
            ? undefined
            : downReason.trim() !== ""
              ? downReason.trim()
              : stillOpen > 0
                ? repairDownReason(openRepairs)
                : undefined,
        dealerId: dealerId === "" ? undefined : (dealerId as Ulid),
        mechanicId: mechanicId === "" ? undefined : (mechanicId as Ulid),
        zoneId: zoneId === "" ? undefined : (zoneId as Ulid),
        checklist: checklist
          .split("\n")
          .map((item) => item.trim())
          .filter((item) => item !== ""),
      };

      const result =
        machine === undefined
          ? await api.create({ ...payload, photoKeys: [] } as never)
          : await api.update(machine.id, payload as Partial<Equipment>);

      if (!result.ok) {
        setError(
          result.error.kind === "validation"
            ? humanizeValidationMessage(result.error.issues[0]?.message ?? "That is not valid")
            : "Could not save that",
        );
        return;
      }

      if (machine === undefined) {
        if (onCreated === undefined) show({ message: `${payload.name} added` });
        else onCreated(result.value);
      } else {
        show({ message: "Machine updated" });
      }
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormPanel
      title={machine === undefined ? "Add machine" : `Edit ${machine.name}`}
      submitLabel={machine === undefined ? "Add machine" : "Save machine"}
      busy={busy}
      error={error}
      onSubmit={(event) => void submit(event)}
      onClose={onClose}
      onDelete={onDelete}
    >
      <TextInput
        label="Name"
        hint="What it is called in the barn, not its model number."
        className="sm:col-span-2"
        value={name}
        onChange={(event) => setName(event.target.value)}
        required
      />
      <Select
        label="Category"
        value={category}
        onChange={(event) => setCategory(event.target.value as EquipmentCategory)}
        options={EQUIPMENT_CATEGORIES.map((value) => ({ value, label: optionLabel(value) }))}
      />
      <Select
        label="Status"
        value={status}
        {...(status !== "down" && stillOpen > 0
          ? {
              hint: `${stillOpen} repair${stillOpen === 1 ? " is" : "s are"} still open. Mark each fixed on the machine's page.`,
            }
          : {})}
        onChange={(event) => setStatus(event.target.value as EquipmentStatus)}
        options={EQUIPMENT_STATUSES.map((value) => ({ value, label: optionLabel(value) }))}
      />
      {status === "down" ? (
        <TextInput
          label="What is wrong"
          hint="Shown on the fleet until it is fixed."
          className="sm:col-span-2"
          value={downReason}
          onChange={(event) => setDownReason(event.target.value)}
        />
      ) : null}
      <TextInput label="Make" value={make} onChange={(event) => setMake(event.target.value)} />
      <TextInput label="Model" value={model} onChange={(event) => setModel(event.target.value)} />
      <TextInput
        label="Year"
        type="number"
        inputMode="numeric"
        numeric
        value={year}
        onChange={(event) => setYear(event.target.value)}
      />
      <TextInput
        label="VIN or serial"
        value={vin}
        onChange={(event) => setVin(event.target.value)}
      />
      <TextInput
        label="Bought"
        type="date"
        value={purchasedOn}
        onChange={(event) => setPurchasedOn(event.target.value)}
      />
      <TextInput
        label="Paid ($)"
        type="number"
        inputMode="decimal"
        step="0.01"
        min="0"
        numeric
        value={price}
        onChange={(event) => setPrice(event.target.value)}
      />
      <TextInput
        label="Registration runs out"
        hint="You get a reminder 30 days before."
        type="date"
        value={registration}
        onChange={(event) => setRegistration(event.target.value)}
      />
      <TextInput
        label="Insurance runs out"
        hint="You get a reminder 30 days before."
        type="date"
        value={insurance}
        onChange={(event) => setInsurance(event.target.value)}
      />
      <Select
        label="Dealer"
        value={dealerId}
        placeholder={dealers.length === 0 ? "No contact tagged dealer" : "None"}
        placeholderChoosable
        {...(dealers.length === 0
          ? { hint: "Tag a contact as dealer in Contacts to pick them here." }
          : {})}
        disabled={dealers.length === 0}
        onChange={(event) => setDealerId(event.target.value)}
        options={dealers}
      />
      <Select
        label="Mechanic"
        value={mechanicId}
        placeholder={mechanics.length === 0 ? "No contact tagged mechanic" : "None"}
        placeholderChoosable
        {...(mechanics.length === 0
          ? { hint: "Tag a contact as mechanic in Contacts to pick them here." }
          : {})}
        disabled={mechanics.length === 0}
        onChange={(event) => setMechanicId(event.target.value)}
        options={mechanics}
      />
      {category === "handling" || zoneId !== "" ? (
        <Select
          label="Where it stands"
          value={zoneId}
          placeholder={stands.length === 0 ? "No tub or chute on the map" : "Not set"}
          placeholderChoosable
          {...(stands.length === 0
            ? { hint: "Draw the tub and chute on the farm map first." }
            : {})}
          disabled={stands.length === 0}
          onChange={(event) => setZoneId(event.target.value)}
          options={stands}
        />
      ) : null}
      <TextArea
        label="Pre-use check"
        hint="One item per line. Whoever runs it ticks these off on its page first."
        className="sm:col-span-2"
        rows={4}
        placeholder={
          category === "handling"
            ? "Head gate latches\nSqueeze pins in\nNo broken welds"
            : "Oil level\nTire pressure\nLights and flashers"
        }
        value={checklist}
        onChange={(event) => setChecklist(event.target.value)}
      />
      <TextInput
        label="Notes"
        className="sm:col-span-2"
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
      />
    </FormPanel>
  );
}
