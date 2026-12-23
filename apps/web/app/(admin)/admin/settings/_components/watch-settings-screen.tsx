"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import { useState } from "react";

import { Button, Checkbox, Section, Select, TextInput, useToast } from "@galaxy-farm/ui";
import {
  DEFAULT_PREG_CHECK_DAYS,
  DEFAULT_WATCH_SETTINGS,
  PREG_CHECK_WAYS,
  propertySchema,
  resolveWatchSettings,
  WATCH_SIGNALS,
  type PregCheckWay,
  type Property,
  type Ulid,
  type WatchSettings,
  type WatchSignal,
  type WatchTrigger,
} from "@galaxy-farm/core";

import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * Settings (spec §6, §5.1).
 *
 * §6 asks for configurable thresholds with per-trigger opt-out and lead time,
 * and the reason all three are needed is the same reason: an alert that fires
 * when nothing needs doing is the one that teaches somebody to swipe the next
 * one away. The full moon is the clearest case — it is in the spec, people
 * weigh it, and it will be the first thing somebody switches off.
 *
 * Stored partial and merged over the defaults, so adding a threshold in a
 * later version does not reset the two somebody had already tuned.
 */

const SIGNAL_LABELS: Readonly<Record<WatchSignal, { title: string; detail: string }>> = {
  cold_snap: {
    title: "Cold snap",
    detail: "A wet newborn chills fast. This is the one that stands on its own.",
  },
  pressure_fall: {
    title: "Barometric fall",
    detail: "Some support, a lot of stockman belief. A front coming through.",
  },
  full_moon: {
    title: "Full moon",
    detail: "Very little support. Here because people weigh it anyway.",
  },
};

export function WatchSettingsScreen({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const { records: properties, loading } = useRecords<Property>("properties", { propertyId });
  const property = properties.find((row) => row.id === propertyId);

  const api = useMutations<Property>(
    "properties",
    "properties",
    propertySchema,
    propertyId,
    actorId,
  );
  const { show } = useToast();

  const stored = resolveWatchSettings(property?.watchSettings);
  const [draft, setDraft] = useState<WatchSettings>(stored);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  // The stored value wins until somebody edits, so a sync arriving from another
  // device is not overwritten by a stale form nobody touched.
  const settings = dirty ? draft : stored;

  function change(patch: Partial<WatchSettings>) {
    setDraft({ ...settings, ...patch });
    setDirty(true);
  }

  function changeTrigger(signal: WatchSignal, patch: Partial<WatchTrigger>) {
    change({
      triggers: {
        ...settings.triggers,
        [signal]: { ...settings.triggers[signal], ...patch },
      },
    });
  }

  async function save() {
    if (property === undefined) return;
    setError(undefined);
    setBusy(true);
    try {
      const result = await api.update(property.id, { watchSettings: settings });
      if (!result.ok) {
        setError(
          result.error.kind === "validation"
            ? humanizeValidationMessage(result.error.issues[0]?.message ?? "That is not valid")
            : "Could not save",
        );
        return;
      }
      setDirty(false);
      show({ message: "Watch settings saved" });
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <RecordsWait />;

  if (property === undefined) {
    return <p className="text-muted">No property on this device yet.</p>;
  }

  const located = property.latitude !== undefined && property.longitude !== undefined;

  return (
    <div className="flex flex-col gap-density">
      {/*
        An `h2`, not an `h1`: this is one tab of `/admin/settings` now, and the
        shell owns the page heading. Two `h1`s on a page is one too many for
        anybody navigating it by headings.
      */}
      <Section
        title="Calving watch"
        description="What the forecast has to do before anybody hears about it."
        actions={
          <Button
            variant="primary"
            onClick={() => void save()}
            busy={busy}
            disabled={!dirty}
            why={"Nothing changed yet"}
          >
            {dirty ? "Save" : "Saved"}
          </Button>
        }
      >
        <span className="sr-only">Calving watch settings</span>
        {/* By exception: located is the ordinary case and says nothing. The
            watch still counts the days without coordinates, but shows no
            weather. */}
        {located ? null : (
          <p className="text-sm text-danger">
            No coordinates, so no forecast. Set the address on the Farm tab.
          </p>
        )}
      </Section>

      <Section
        title="Weaning"
        description="A window, not a birthday: calves may come off from the first age and must be off by the second. Not the 205-day adjusted weaning weight, which is a measurement."
      >
        <div className="grid grid-cols-1 gap-density sm:grid-cols-2 lg:grid-cols-4">
          <TextInput
            label="May be weaned from (days)"
            hint={`Default ${DEFAULT_WATCH_SETTINGS.weaningEarliestDays}. Read off the youngest.`}
            type="number"
            value={String(settings.weaningEarliestDays)}
            onChange={(event) => change({ weaningEarliestDays: Number(event.target.value) })}
          />
          <TextInput
            label="Must be weaned by (days)"
            hint={`Default ${DEFAULT_WATCH_SETTINGS.weaningLatestDays}. Read off the oldest.`}
            type="number"
            value={String(settings.weaningLatestDays)}
            onChange={(event) => change({ weaningLatestDays: Number(event.target.value) })}
          />
          <TextInput
            label="Warning (days ahead)"
            hint={`Default ${DEFAULT_WATCH_SETTINGS.weaningLeadDays}.`}
            type="number"
            value={String(settings.weaningLeadDays)}
            onChange={(event) => change({ weaningLeadDays: Number(event.target.value) })}
          />
          <TextInput
            label="Group calves born within (days)"
            hint={`Default ${DEFAULT_WATCH_SETTINGS.weaningBatchWindowDays}, about one heat cycle.`}
            type="number"
            value={String(settings.weaningBatchWindowDays)}
            onChange={(event) => change({ weaningBatchWindowDays: Number(event.target.value) })}
          />
        </div>

        {/*
          Said here rather than left to the save to reject, because somebody
          typing a window wider than the range has done something reasonable
          that produces an unreasonable result — every group too spread out to
          come off in one piece — and finding that out from the dashboard a
          week later is a bad way to learn it.
        */}
        {settings.weaningBatchWindowDays >
        settings.weaningLatestDays - settings.weaningEarliestDays ? (
          <p className="text-sm text-danger">
            Groups span up to {settings.weaningBatchWindowDays} days but the window is only{" "}
            {settings.weaningLatestDays - settings.weaningEarliestDays} — a group that wide cannot
            be weaned in one piece.
          </p>
        ) : null}
      </Section>

      <Section
        title="Thresholds"
        description="The default numbers, until somebody here changes one."
      >
        <div className="grid grid-cols-1 gap-density sm:grid-cols-2 lg:grid-cols-3">
          <TextInput
            label="Calf chill (°F)"
            hint={`Default ${DEFAULT_WATCH_SETTINGS.calfChillF}.`}
            type="number"
            value={String(settings.calfChillF)}
            onChange={(event) => change({ calfChillF: Number(event.target.value) })}
          />
          <TextInput
            label="Pressure fall (hPa / 24h)"
            hint={`Default ${DEFAULT_WATCH_SETTINGS.pressureFallHpa}, about 0.12 inHg.`}
            type="number"
            step="0.1"
            value={String(settings.pressureFallHpa)}
            onChange={(event) => change({ pressureFallHpa: Number(event.target.value) })}
          />
          <TextInput
            label="Full moon window (days)"
            hint="How near a full moon still counts."
            type="number"
            value={String(settings.fullMoonDays)}
            onChange={(event) => change({ fullMoonDays: Number(event.target.value) })}
          />
          <TextInput
            label="Calving window (days either side)"
            hint={`Default ${DEFAULT_WATCH_SETTINGS.calvingWindowDays}.`}
            type="number"
            value={String(settings.calvingWindowDays)}
            onChange={(event) => change({ calvingWindowDays: Number(event.target.value) })}
          />
          <TextInput
            label="Gestation (days)"
            hint="A flat 283 for every breed."
            type="number"
            value={String(settings.gestationDays)}
            onChange={(event) => change({ gestationDays: Number(event.target.value) })}
          />
          <TextInput
            label="Hard freeze (°F)"
            hint="A low at or below this means cover the tanks."
            type="number"
            value={String(settings.hardFreezeF)}
            onChange={(event) => change({ hardFreezeF: Number(event.target.value) })}
          />
          <TextInput
            label="Drip the faucets at (°F)"
            hint={`Default ${DEFAULT_WATCH_SETTINGS.faucetDripF}: any forecast freezing or below.`}
            type="number"
            value={String(settings.faucetDripF)}
            onChange={(event) => change({ faucetDripF: Number(event.target.value) })}
          />
          <TextInput
            label="Prolonged freeze (hours)"
            hint={`Default ${DEFAULT_WATCH_SETTINGS.prolongedFreezeHours}: this many hours in a row at 32 or below also means cover the tanks.`}
            type="number"
            min="1"
            value={String(settings.prolongedFreezeHours)}
            onChange={(event) => change({ prolongedFreezeHours: Number(event.target.value) })}
          />
        </div>
      </Section>

      <Section
        title="Pregnancy checks"
        description="When a bred cow is due her check, by the way the vet checks. The vet's or the lab's own days win over these."
      >
        <div className="grid grid-cols-1 gap-density sm:grid-cols-2 lg:grid-cols-4">
          <Select
            label="How the vet checks"
            options={PREG_CHECK_WAYS.map((way) => ({ value: way, label: PREG_CHECK_LABEL[way] }))}
            value={settings.pregCheckMethod}
            onChange={(event) => change({ pregCheckMethod: event.target.value as PregCheckWay })}
          />
          {PREG_CHECK_WAYS.map((way) => (
            <TextInput
              key={way}
              label={`${PREG_CHECK_LABEL[way]} from day`}
              hint={`Default ${DEFAULT_PREG_CHECK_DAYS[way]} days after breeding.`}
              type="number"
              min="14"
              max="120"
              value={String(settings.pregCheckDays[way])}
              onChange={(event) =>
                change({
                  pregCheckDays: { ...settings.pregCheckDays, [way]: Number(event.target.value) },
                })
              }
            />
          ))}
        </div>
      </Section>

      <Section
        title="Semen tank"
        description="When the nitrogen is due to be read, and the depth below which the straws are at risk."
      >
        <div className="grid grid-cols-1 gap-density sm:grid-cols-2 lg:grid-cols-3">
          <TextInput
            label="Read the nitrogen every (days)"
            hint={`Default ${DEFAULT_WATCH_SETTINGS.tankCheckDays}, about once a quarter.`}
            type="number"
            min="1"
            value={String(settings.tankCheckDays)}
            onChange={(event) => change({ tankCheckDays: Number(event.target.value) })}
          />
          <TextInput
            label="Minimum depth (inches)"
            hint="The tank maker's number. Left blank, the tank is flagged below 6 inches."
            type="number"
            step="0.5"
            min="0.5"
            value={
              settings.tankMinimumInches === undefined ? "" : String(settings.tankMinimumInches)
            }
            onChange={(event) =>
              change({
                tankMinimumInches:
                  event.target.value === "" ? undefined : Number(event.target.value),
              })
            }
          />
          <TextInput
            label="Holding time (days)"
            hint="The maker's figure for a full tank. Checks further apart than this are flagged."
            type="number"
            step="1"
            min="1"
            value={settings.tankHoldingDays === undefined ? "" : String(settings.tankHoldingDays)}
            onChange={(event) =>
              change({
                tankHoldingDays: event.target.value === "" ? undefined : Number(event.target.value),
              })
            }
          />
        </div>
      </Section>

      <Section
        title="Which signals speak up"
        description="Off means it is never computed. Lead time is how far ahead you hear about it."
      >
        <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
          {WATCH_SIGNALS.map((signal) => (
            <li key={signal} className="px-4 py-3">
              <div className="flex flex-wrap items-end justify-between gap-density">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-semibold text-ink">{SIGNAL_LABELS[signal].title}</span>
                  <span className="max-w-prose text-sm text-muted">
                    {SIGNAL_LABELS[signal].detail}
                  </span>
                </div>
                <div className="flex flex-wrap items-end gap-density">
                  <Checkbox
                    label="On"
                    checked={settings.triggers[signal].enabled}
                    onChange={(event) => changeTrigger(signal, { enabled: event.target.checked })}
                  />
                  <TextInput
                    label="Lead (hours)"
                    type="number"
                    value={String(settings.triggers[signal].leadHours)}
                    onChange={(event) =>
                      changeTrigger(signal, { leadHours: Number(event.target.value) })
                    }
                    disabled={!settings.triggers[signal].enabled}
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      {error === undefined ? null : (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

const PREG_CHECK_LABEL: Record<PregCheckWay, string> = {
  blood: "Blood test",
  ultrasound: "Ultrasound",
  palpation: "Palpation",
};
