"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Check } from "@phosphor-icons/react/dist/ssr";

import { AnimalFace, HalterSwatch, PageBody, faceOf, useToast } from "@galaxy-farm/ui";
import type { Animal, Contact, Ulid } from "@galaxy-farm/core";
import {
  BARN_PARTS,
  BARN_PART_LABELS,
  type BarnPart,
  type ProgramEnrollment,
  type TrainingLog,
} from "@galaxy-farm/module-business";

import { KEPT_NOTE, keptShows, useKeptTaps } from "@/app/(kiosk)/kiosk/_components/kept-taps";
import { KioskFetching, KioskHeader } from "@/app/(kiosk)/kiosk/_components/kiosk-header";
import { unsettled } from "@/app/(kiosk)/kiosk/_components/tap-overrides";
import { useSyncEngine } from "@/app/_components/sync-provider";
import { halterName, showCalves, type ShowCalf } from "@/lib/glxy";
import { useRecords } from "@/lib/local/use-records";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * The barn day board (Eli, 2026-12-01).
 *
 * Read across the barn: a column a calf, headed by the halter she wears, and
 * a row a step, part of the day by part of the day. A cell is a big tick.
 * A step one calf does differently (rinsed in the chute because she cannot
 * lead yet, the halter going on) says so in her own cell. The part of the
 * day it is now is drawn first and marked.
 *
 * Ticks are written through a kiosk action as the calf's training log, so
 * the admin's calf page and the owner's count of days worked agree.
 */

/** Noon on the day in this device's timezone; see `ChoreBoard`. */
function dayString(date: Date): string {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0).toISOString();
}

function partNow(date: Date): BarnPart {
  const hour = date.getHours();
  return hour < 11 ? "morning" : hour < 16 ? "midday" : "evening";
}

interface Row {
  readonly key: string;
  readonly label: string;
  readonly part: BarnPart;
}

/** Every step any calf has today, in the order they are done. */
function rowsFor(calves: readonly ShowCalf[]): Row[] {
  const rows = new Map<string, Row & { readonly count: Map<string, number> }>();
  for (const calf of calves) {
    for (const step of calf.steps) {
      const row = rows.get(step.key) ?? { ...step, count: new Map<string, number>() };
      row.count.set(step.label, (row.count.get(step.label) ?? 0) + 1);
      rows.set(step.key, row);
    }
  }
  return [...rows.values()].map((row) => {
    // The wording most calves have heads the row; the rest say theirs.
    const label = [...row.count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? row.label;
    return { key: row.key, label, part: row.part };
  });
}

export function BarnDayScreen({ propertyId }: { readonly propertyId: Ulid }) {
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: enrollments, loading } = useRecords<ProgramEnrollment>(
    "programEnrollments",
    query,
  );
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: contacts } = useRecords<Contact>("contacts", query);
  const { records: logs } = useRecords<TrainingLog>("trainingLogs", query);
  const { syncNow, caughtUp } = useSyncEngine();
  const { show } = useToast();
  const { kept, send, takeBack } = useKeptTaps();
  /** Ticks still waiting to send (no signal): drawn until the store has them. */
  const waiting = useMemo(() => keptShows(kept, "barn"), [kept]);
  const [, startTransition] = useTransition();
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  /** What a tapped cell shows until the synced store agrees. */
  const [overrides, setOverrides] = useState<ReadonlyMap<string, boolean>>(new Map());

  const today = useMemo(() => new Date(), []);
  const now = partNow(today);
  const calves = useMemo(
    () => showCalves({ enrollments, animals, contacts, logs, date: today }),
    [enrollments, animals, contacts, logs, today],
  );
  const rows = useMemo(() => rowsFor(calves), [calves]);
  const parts = [now, ...BARN_PARTS.filter((part) => part !== now)];

  // A step un-ticked on another screen has to read so here: the tap's own
  // answer is kept only until the store agrees with it.
  useEffect(() => {
    const stored = new Map(
      calves.flatMap((calf) =>
        calf.steps.map((step) => [`${calf.enrollment.id}:${step.key}`, calf.ticked.has(step.key)]),
      ),
    );
    setOverrides((current) => unsettled(current, stored));
  }, [calves]);

  const cellId = (calf: ShowCalf, key: string) => `${calf.enrollment.id}:${key}`;
  const isDone = (calf: ShowCalf, key: string) => {
    const held = waiting.get(cellId(calf, key));
    return (
      overrides.get(cellId(calf, key)) ??
      (held === undefined ? calf.ticked.has(key) : held === true)
    );
  };

  function toggle(calf: ShowCalf, key: string) {
    if (busy.has(cellId(calf, key))) return;
    change(calf, key, !isDone(calf, key), false);
  }

  /**
   * Tick or un-tick one step for one calf. `undoing` is the toast's Undo: it
   * says so and offers nothing further. One toast at a time, as on the chore
   * board (decision 99).
   */
  function change(calf: ShowCalf, key: string, done: boolean, undoing: boolean) {
    const id = cellId(calf, key);
    setBusy((current) => new Set(current).add(id));
    setOverrides((current) => new Map(current).set(id, done));

    startTransition(async () => {
      const result = await send(
        "barn",
        { enrollmentId: calf.enrollment.id, step: key, day: dayString(today), done },
        { [id]: done },
      );
      setBusy((current) => new Set([...current].filter((other) => other !== id)));
      if (!result.ok) {
        // Put the tick back the way it was, and say why.
        setOverrides((current) => new Map([...current].filter(([other]) => other !== id)));
        show({ message: result.error, tone: "danger" });
        return;
      }
      const step = calf.steps.find((candidate) => candidate.key === key)?.label ?? key;
      // Kept with no signal: it is on this screen's list, not yet sent.
      const held = "kept" in result ? result.kept : undefined;
      show(
        undoing
          ? { message: "Taken back", tone: "success", key: "kiosk-tick" }
          : {
              message: `${calf.label}: ${step} ${done ? "done" : "not done"}${held === undefined ? "" : `. ${KEPT_NOTE}`}`,
              tone: "success",
              key: "kiosk-tick",
              action: {
                label: "Undo",
                onAct: () => {
                  // One that never left this screen is dropped from the list.
                  if (held !== undefined && takeBack(held)) {
                    setOverrides(
                      (current) => new Map([...current].filter(([other]) => other !== id)),
                    );
                    show({ message: "Taken back", tone: "success", key: "kiosk-tick" });
                    return;
                  }
                  change(calf, key, !done, true);
                },
              },
            },
      );
      await syncNow();
    });
  }

  const cells = calves.flatMap((calf) => calf.steps.map((step) => ({ calf, key: step.key })));
  const left = cells.filter(({ calf, key }) => !isDone(calf, key)).length;

  return (
    <PageBody>
      <KioskHeader
        title="Barn day"
        fact={
          loading
            ? undefined
            : calves.length === 0
              ? caughtUp === false
                ? undefined
                : "No calves on the program"
              : left === 0
                ? "Everyone's day is done"
                : `${BARN_PART_LABELS[now]} · ${left} of ${cells.length} left`
        }
      />

      {loading ? (
        <RecordsWait />
      ) : calves.length === 0 && caughtUp === false ? (
        <KioskFetching what="the show string" />
      ) : calves.length === 0 ? (
        <p className="text-muted">
          Nobody on the program. Calves are put on under Business, Show string.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-1">
            <thead>
              <tr>
                <th scope="col" className="sr-only">
                  Step
                </th>
                {calves.map((calf) => (
                  <th
                    key={calf.enrollment.id}
                    scope="col"
                    className="min-w-[8.5rem] bg-raised p-2 text-left align-bottom"
                  >
                    <span className="flex flex-col gap-1">
                      <HalterSwatch
                        color={calf.enrollment.halterColor}
                        name={halterName(calf.enrollment.halterColor) ?? "Halter"}
                        showName
                        size="kiosk"
                      />
                      <span className="flex items-center gap-2">
                        <AnimalFace {...faceOf(calf.animal, calf.label)} size="sm" />
                        <span className="font-heading text-lg leading-tight text-ink">
                          {calf.label}
                        </span>
                      </span>
                      <span className="text-base font-normal text-muted">
                        {calf.owner} · day {calf.day}
                      </span>
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            {parts.map((part) => {
              const partRows = rows.filter((row) => row.part === part);
              if (partRows.length === 0) return null;
              return (
                <tbody key={part}>
                  <tr>
                    <th
                      scope="colgroup"
                      colSpan={calves.length + 1}
                      className={`border-t-4 px-2 pt-3 text-left text-xl ${
                        part === now ? "border-action text-ink" : "border-rule text-muted"
                      }`}
                    >
                      {BARN_PART_LABELS[part]}
                      {part === now ? (
                        <span className="ml-2 text-base font-semibold text-action">Now</span>
                      ) : null}
                    </th>
                  </tr>
                  {partRows.map((row) => (
                    <tr key={row.key}>
                      <th
                        scope="row"
                        className="min-w-[11rem] bg-panel p-2 text-left text-lg font-normal text-ink"
                      >
                        {row.label}
                      </th>
                      {calves.map((calf) => {
                        const step = calf.steps.find((candidate) => candidate.key === row.key);
                        if (step === undefined) {
                          return <td key={calf.enrollment.id} className="bg-canvas" />;
                        }
                        const done = isDone(calf, row.key);
                        const own = step.label === row.label ? undefined : step.label;
                        return (
                          <td key={calf.enrollment.id} className="p-0">
                            <button
                              type="button"
                              onClick={() => toggle(calf, row.key)}
                              disabled={busy.has(cellId(calf, row.key))}
                              aria-pressed={done}
                              aria-label={`${calf.label}: ${step.label}, ${done ? "done" : "not done"}`}
                              className={`flex min-h-[4rem] w-full items-center gap-2 border-l-4 p-2 text-left disabled:opacity-40 ${
                                done
                                  ? "border-calm bg-panel"
                                  : "border-edge bg-panel hover:bg-canvas"
                              }`}
                            >
                              <span
                                aria-hidden
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 ${
                                  done ? "border-calm bg-calm text-canvas" : "border-edge"
                                }`}
                              >
                                {done ? <Check size={20} weight="bold" /> : null}
                              </span>
                              <span className="flex min-w-0 flex-1 flex-col">
                                {own === undefined ? null : (
                                  <span className="text-base font-semibold leading-tight text-ink">
                                    {own}
                                  </span>
                                )}
                                {/* A word as well as the tick, for sun on the screen. */}
                                <span className={`text-base ${done ? "text-calm" : "text-muted"}`}>
                                  {done ? "Done" : "To do"}
                                </span>
                              </span>
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              );
            })}
          </table>
        </div>
      )}
    </PageBody>
  );
}
