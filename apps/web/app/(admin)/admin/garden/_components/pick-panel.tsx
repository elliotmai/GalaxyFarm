"use client";

import Link from "next/link";
import { useState } from "react";

import { Button, Modal, Section, useToast } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";
import {
  harvestHold,
  harvestLogSchema,
  type Bed,
  type Crop,
  type GardenCareLog,
  type HarvestLog,
  type HarvestUnit,
  type Planting,
  type Variety,
} from "@galaxy-farm/module-garden";

import {
  formatDate,
  holdSource,
  quantityLabel,
} from "@/app/(admin)/admin/garden/_components/labels";
import { LandRow, RowAction, RowList } from "@/app/(admin)/admin/pastures/_components/land-kit";
import { byId, varietyLabel } from "@/lib/garden";
import { useMutations } from "@/lib/local/mutations";

/**
 * Picking, in two taps (GARDEN-R2).
 *
 * The full harvest form wants a planting, a day, an amount and a unit, which
 * is four fields with dirt on your hands. Here the row is the planting and
 * today is the day, so what is left is the amount: tap Picked, tap a basket.
 * Undo stays up for ten seconds. Anything the presets do not fit, or another
 * day, goes through the harvest log.
 */

interface Preset {
  readonly quantity?: number | undefined;
  readonly unit: HarvestUnit;
}

/** The baskets a kitchen garden is picked into, smallest first. */
const PRESETS: readonly Preset[] = [
  { quantity: 1, unit: "lb" },
  { quantity: 5, unit: "lb" },
  { quantity: 1, unit: "dozen" },
  { quantity: 1, unit: "bunch" },
  { quantity: 1, unit: "gallon" },
  { quantity: 1, unit: "bushel" },
];

const presetLabel = (preset: Preset) => quantityLabel(preset.quantity, preset.unit, "Not weighed");
// By what the button says, so a stored 0.999 lb is not a second "1 lb" button.
const sameAs = (left: Preset, right: Preset) => presetLabel(left) === presetLabel(right);

export function PickPanel({
  plantings,
  harvests,
  care,
  beds,
  varieties,
  crops,
  propertyId,
  actorId,
}: {
  readonly plantings: readonly Planting[];
  readonly harvests: readonly HarvestLog[];
  /** Sprays and manure, so a picking inside an interval is warned about (GARDEN-R7). */
  readonly care: readonly GardenCareLog[];
  readonly beds: readonly Bed[];
  readonly varieties: readonly Variety[];
  readonly crops: readonly Crop[];
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const api = useMutations<HarvestLog>(
    "harvestLogs",
    "harvestLogs",
    harvestLogSchema,
    propertyId,
    actorId,
  );
  const { show } = useToast();
  const [picking, setPicking] = useState<Planting | undefined>();
  const [saving, setSaving] = useState(false);

  const bedName = (planting: Planting) =>
    planting.bedId === undefined ? undefined : byId(beds).get(planting.bedId)?.name;
  const name = (planting: Planting) => varietyLabel(byId(varieties).get(planting.varietyId), crops);

  // The latest picking of each planting, for "last picked" and its preset.
  const last = new Map<Ulid, HarvestLog>();
  for (const log of harvests) {
    const held = last.get(log.plantingId);
    if (held === undefined || log.harvestedOn > held.harvestedOn) last.set(log.plantingId, log);
  }

  const ready = plantings
    .filter((planting) => planting.status === "harvesting")
    .map((planting) => ({ planting, bed: bedName(planting) ?? "", name: name(planting) }))
    .sort((left, right) => left.bed.localeCompare(right.bed) || left.name.localeCompare(right.name))
    .map((row) => row.planting);

  if (ready.length === 0) return null;

  /** Last time's amount first, when it is not one of the baskets already. */
  function presetsFor(planting: Planting): Preset[] {
    const previous = last.get(planting.id);
    // A picking nobody weighed has no amount to offer again.
    const usual =
      previous?.quantity === undefined
        ? undefined
        : { quantity: previous.quantity, unit: previous.unit };
    return usual === undefined || PRESETS.some((preset) => sameAs(preset, usual))
      ? [...PRESETS]
      : [usual, ...PRESETS];
  }

  async function record(planting: Planting, preset: Preset) {
    if (saving) return;
    setSaving(true);
    const result = await api
      .create({
        plantingId: planting.id,
        harvestedOn: new Date(),
        quantity: preset.quantity,
        unit: preset.unit,
      } as never)
      .catch(() => undefined)
      .finally(() => setSaving(false));
    if (result === undefined || !result.ok) {
      show({ message: "Could not record that picking. Try again.", tone: "danger" });
      return;
    }
    setPicking(undefined);
    const made = result.value;
    show({
      message:
        preset.quantity === undefined
          ? `Picked ${name(planting)}, not weighed`
          : `Picked ${presetLabel(preset)} of ${name(planting)}`,
      tone: "success",
      action: {
        label: "Undo",
        // crud-guard: allow-unconfirmed — the Undo on the toast for a picking just logged
        onAct: () => void api.remove(made.id, "Undone"),
      },
    });
  }

  const hold = picking === undefined ? undefined : harvestHold(picking, care, new Date());

  return (
    <Section
      title="Picking"
      actions={
        <Link
          href="/admin/garden/harvest?tab=harvest"
          className="inline-flex min-h-target items-center text-sm font-semibold text-action underline-offset-2 hover:underline"
        >
          Harvest log
        </Link>
      }
    >
      <RowList label="Ready to pick">
        {ready.map((planting) => {
          const previous = last.get(planting.id);
          return (
            <LandRow
              key={planting.id}
              title={name(planting)}
              line={[
                bedName(planting),
                previous === undefined
                  ? "not picked yet"
                  : `last picked ${formatDate(previous.harvestedOn)}`,
              ]
                .filter((part) => part !== undefined)
                .join(" · ")}
              action={
                <RowAction label={`Picked ${name(planting)}`} onClick={() => setPicking(planting)}>
                  Picked
                </RowAction>
              }
            />
          );
        })}
      </RowList>

      {picking === undefined ? null : (
        <Modal
          placement="side"
          title={`Picked ${name(picking)}`}
          description={`Today${bedName(picking) === undefined ? "" : `, from ${bedName(picking)}`}. Tap how much.`}
          onClose={() => setPicking(undefined)}
          footer={<Button onClick={() => setPicking(undefined)}>Cancel</Button>}
        >
          <div className="flex flex-col gap-density">
            {hold === undefined ? null : (
              <p className="text-sm text-danger">
                Inside a pre-harvest interval: {holdSource(hold.entry)}. Picking is allowed from{" "}
                {formatDate(hold.allowedFrom)}. It still records.
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              {presetsFor(picking).map((preset) => (
                <Button
                  key={presetLabel(preset)}
                  className="min-h-[56px]"
                  disabled={saving}
                  onClick={() => void record(picking, preset)}
                >
                  {presetLabel(preset)}
                </Button>
              ))}
              <Button
                className="min-h-[56px]"
                disabled={saving}
                onClick={() => void record(picking, { unit: "each" })}
              >
                Not weighed
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </Section>
  );
}
