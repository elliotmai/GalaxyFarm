"use client";

import { useState } from "react";

import {
  AnimalRow,
  Button,
  EmptyState,
  Section,
  StatusChip,
  useToast,
  type StatusKind,
  useHashSearch,
  faceOf,
} from "@galaxy-farm/ui";
import type { Animal, Ulid } from "@galaxy-farm/core";
import {
  breedingBatches,
  catchList,
  cowsStillHere,
  phaseOf,
  protocolTimeline,
  type CatchJob,
  type GroupFacts,
  STEP_LABELS,
} from "@galaxy-farm/module-cattle";

import { matchesTag } from "@/app/_components/ear-tag";
import { SEARCH_FROM, TagSearch } from "@/app/_components/tag-search";

import { batchLabel, formatDay, formatTime, ownerCowLabel } from "./format";
import { PickUpSheet } from "./pickup-sheet";
import type { GroupApi } from "./use-group";

/**
 * The run sheet: one scrolling list for the open group, in the order the day
 * wants them. Every row is a cow (or an owner to pick up), her face, who she
 * is, the next thing she needs, and one Done button. Catch pens are no longer
 * separate lists, so a cow is found once (redesign: pain 2).
 */
export function TodayPanel({ api, facts }: { api: GroupApi; facts: GroupFacts<Animal> }) {
  const now = new Date();
  const jobs = catchList(facts, now);
  const { day } = phaseOf(facts.group, now);

  return (
    <div className="flex flex-col gap-density">
      {jobs.length === 0 ? (
        <EmptyState
          title="Nobody to catch today"
          detail={
            day < 0
              ? `The CIDRs go in on ${formatDay(facts.group.startsOn)}.`
              : "Every step due so far is done."
          }
        />
      ) : (
        jobs.map((job) => <JobRows key={job.key} job={job} api={api} now={now} />)
      )}

      <Section title="The protocol">
        <ol className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
          {protocolTimeline(facts.group).map((step) => {
            const past = (step.to ?? step.from).getTime() < now.getTime() - 12 * 3600_000;
            return (
              <li
                key={step.label}
                className={`flex items-baseline justify-between gap-density px-density py-3 ${past ? "text-muted" : "text-ink"}`}
              >
                <span className="text-density font-semibold">{step.label}</span>
                <span className="text-sm tabular-nums">
                  {formatDay(step.from)}
                  {step.to === undefined ? "" : ` to ${formatDay(step.to)}`}
                </span>
              </li>
            );
          })}
        </ol>
      </Section>
    </div>
  );
}

/**
 * A run-sheet list: one job's rows, under a heading that says what the job is
 * and, for a protocol step, one button for the whole pen ("All done"), as the
 * old Today panel had it. A big job gets a tag search above its rows.
 */
function JobRows({ job, api, now }: { job: CatchJob<Animal>; api: GroupApi; now: Date }) {
  const { show } = useToast();
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useHashSearch("q");
  const heading =
    job.kind === "steps"
      ? `${job.label}${job.late ? " (overdue)" : ""}`
      : job.kind === "breed"
        ? "Breed on heat"
        : "Pick up";
  const ownerOf = (cow: Animal) =>
    cow.ownership === "own"
      ? "ours"
      : (api.contacts.find((contact) => contact.id === cow.ownerId)?.name ?? "");
  // Every cow in the job, for the "All done" count and the search.
  const cows: readonly Animal[] = job.kind === "breed" ? job.cows.map(({ cow }) => cow) : job.cows;
  const big = cows.length >= SEARCH_FROM;

  async function allDone(list: readonly Animal[]) {
    if (job.kind !== "steps") return;
    setBusy(true);
    const made: Ulid[] = [];
    try {
      for (const cow of list) made.push(...(await api.markStep([cow.id], job.left(cow))));
      show({
        message: `${job.label}: ${list.length} head done`,
        tone: "success",
        action: { label: "Undo", onAct: () => void api.undoSteps(made) },
      });
    } catch {
      // Some may have saved before the signal went: say how many, and offer Undo for those.
      show({
        message: `${made.length === 0 ? "That did not save" : "Only some saved"}. Check the signal and try the rest again.`,
        tone: "danger",
        ...(made.length === 0
          ? {}
          : { action: { label: "Undo", onAct: () => void api.undoSteps(made) } }),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label={heading} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">{heading}</h2>
        {job.kind === "steps" && cows.length > 0 ? (
          <Button variant="primary" busy={busy} onClick={() => void allDone(cows)}>
            All done
          </Button>
        ) : null}
      </div>
      {big && job.kind !== "pickup" ? (
        <TagSearch
          value={query}
          onChange={setQuery}
          count={cows.length}
          shown={cows.filter((cow) => matchesTag(cow, query, ownerOf(cow))).length}
        />
      ) : null}
      <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
        {job.kind === "steps" ? (
          cows
            .filter((cow) => matchesTag(cow, query, ownerOf(cow)))
            .map((cow) => <StepRow key={`${job.key}-${cow.id}`} job={job} cow={cow} api={api} />)
        ) : job.kind === "breed" ? (
          breedBatches(job, now, query, ownerOf, api)
        ) : (
          <PickupRows job={job} api={api} />
        )}
      </ul>
    </section>
  );
}

/**
 * Heat rows, one batch at a time: the cows whose heats line up are bred in one
 * go, so each batch gets its own title, as the old Today panel had it.
 */
function breedBatches(
  job: Extract<CatchJob<Animal>, { kind: "breed" }>,
  now: Date,
  query: string,
  ownerOf: (cow: Animal) => string,
  api: GroupApi,
) {
  return breedingBatches(job.cows, now).flatMap((batch) => {
    const rows = batch.cows.filter(({ cow }) => matchesTag(cow, query, ownerOf(cow)));
    if (rows.length === 0) return [];
    return [
      <li
        key={`batch-${batch.at.getTime()}`}
        className="bg-raised px-density py-1 text-sm font-semibold text-ink"
      >
        {batchLabel(batch.at, batch.late, now)}: {batch.cows.length}
      </li>,
      ...rows.map(({ cow, heat }) => (
        <BreedRow
          key={`${batch.at.getTime()}-${cow.id}`}
          cow={cow}
          standing={heat.standing}
          first={heat.first}
          api={api}
        />
      )),
    ];
  });
}

function StepRow({
  job,
  cow,
  api,
}: {
  job: Extract<CatchJob<Animal>, { kind: "steps" }>;
  cow: Animal;
  api: GroupApi;
}) {
  const { show } = useToast();
  const [busy, setBusy] = useState(false);
  const left = job.left(cow);
  const status: StatusKind = job.late ? "overdue" : "due";

  async function done() {
    setBusy(true);
    try {
      const made: Ulid[] = await api.markStep([cow.id], left);
      show({
        message: `${job.label}: ${ownerCowLabel(cow, api.contacts)} done`,
        tone: "success",
        action: { label: "Undo", onAct: () => void api.undoSteps(made) },
      });
    } catch {
      show({ message: "That did not save. Check the signal and try again.", tone: "danger" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="px-density py-2">
      <AnimalRow
        face={faceOf(cow, ownerCowLabel(cow, api.contacts))}
        title={ownerCowLabel(cow, api.contacts)}
        sub={
          left.length < job.steps.length
            ? `Still needs ${left.map((step) => STEP_LABELS[step]).join(" and ")}`
            : `Due ${formatDay(job.dueOn)}`
        }
        chip={<StatusChip kind={status} label={status === "overdue" ? "Overdue" : "Due"} />}
        action={<DoneButton busy={busy} onClick={() => void done()} />}
      />
    </li>
  );
}

function BreedRow({
  cow,
  standing,
  first,
  api,
}: {
  cow: Animal;
  standing: boolean;
  first: Date;
  api: GroupApi;
}) {
  const { show } = useToast();
  const [busy, setBusy] = useState(false);

  async function bred() {
    setBusy(true);
    try {
      const result = await api.markBred(cow.id, new Date());
      if (!result.ok) {
        show({
          message: `Could not mark ${ownerCowLabel(cow, api.contacts)} bred`,
          tone: "danger",
        });
        return;
      }
      show({
        message: `${ownerCowLabel(cow, api.contacts)} marked bred`,
        tone: "success",
        action: { label: "Undo", onAct: () => void api.undoBred(result.value.id) },
      });
    } catch {
      show({ message: "That did not save. Check the signal and try again.", tone: "danger" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="px-density py-2">
      <AnimalRow
        face={faceOf(cow, ownerCowLabel(cow, api.contacts))}
        title={ownerCowLabel(cow, api.contacts)}
        sub={`First seen ${formatTime(first)}`}
        chip={
          standing ? (
            <StatusChip kind="heat" label="Standing" />
          ) : (
            <StatusChip kind="info" label="Patch" />
          )
        }
        action={<DoneButton label="Bred" busy={busy} onClick={() => void bred()} />}
      />
    </li>
  );
}

function PickupRows({
  job,
  api,
}: {
  job: Extract<CatchJob<Animal>, { kind: "pickup" }>;
  api: GroupApi;
}) {
  const due = new Set(job.cows.map((cow) => cow.id));
  const drops = api.drops.filter(
    (drop) => drop.pickedUpOn === undefined && cowsStillHere(drop).some((id) => due.has(id)),
  );

  // The drop-off whose pick-up sheet is open, if any.
  const [sheetFor, setSheetFor] = useState<Ulid | undefined>(undefined);
  const sheetDrop = drops.find((drop) => drop.id === sheetFor);

  return (
    <>
      {drops.map((drop) => {
        const owner = api.contacts.find((contact) => contact.id === drop.ownerId);
        const cows = job.cows.filter((cow) => cowsStillHere(drop).includes(cow.id));
        return (
          <li key={drop.id} className="px-density py-2">
            <AnimalRow
              face={faceOf(cows[0], owner?.name ?? "Owner")}
              title={owner?.name ?? "Owner"}
              sub={cows.map((cow) => ownerCowLabel(cow, api.contacts)).join(", ")}
              chip={<StatusChip kind="due" label="Due back" />}
              action={<DoneButton label="Picked up" onClick={() => setSheetFor(drop.id)} />}
            />
          </li>
        );
      })}
      {sheetDrop === undefined ? null : (
        <PickUpSheet api={api} drop={sheetDrop} onClose={() => setSheetFor(undefined)} />
      )}
    </>
  );
}

/** The one big button on a run-sheet row: a full touch target, always the same place. */
function DoneButton({
  label = "Done",
  busy,
  onClick,
}: {
  label?: string;
  busy?: boolean;
  onClick: () => void;
}) {
  return (
    <Button variant="primary" className="min-h-11 min-w-[6.5rem]" busy={busy} onClick={onClick}>
      {label}
    </Button>
  );
}
