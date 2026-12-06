"use client";

import { useState } from "react";

import { Button, EmptyState, Pill, Section, useToast } from "@galaxy-farm/ui";
import type { Animal, Ulid } from "@galaxy-farm/core";
import {
  breedingBatches,
  catchList,
  phaseOf,
  protocolTimeline,
  type CatchJob,
  type GroupFacts,
  STEP_LABELS,
} from "@galaxy-farm/module-cattle";

import { EarTag, matchesTag } from "@/app/_components/ear-tag";
import { SEARCH_FROM, TagSearch } from "@/app/_components/tag-search";

import { batchLabel, cowLabel, formatDay, formatTime, ownerCowLabel, ownerSurname } from "./format";
import { PickUpSheet } from "./pickup-sheet";
import type { GroupApi } from "./use-group";

/**
 * Who to catch today and what for. One list per catch, so the pen is filled
 * once: tick a cow off as she goes through the chute, or the whole job at once.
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
        jobs.map((job) => <Job key={job.key} job={job} api={api} />)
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

function Job({ job, api }: { job: CatchJob<Animal>; api: GroupApi }) {
  if (job.kind === "steps") return <StepJob job={job} api={api} />;
  if (job.kind === "breed") return <BreedJob job={job} api={api} />;
  return <PickupJob job={job} api={api} />;
}

function StepJob({
  job,
  api,
}: {
  job: Extract<CatchJob<Animal>, { kind: "steps" }>;
  api: GroupApi;
}) {
  const { show } = useToast();
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const ownerOf = (cow: Animal) =>
    cow.ownership === "own"
      ? "ours"
      : (api.contacts.find((contact) => contact.id === cow.ownerId)?.name ?? "");
  const listed = job.cows.filter((cow) => matchesTag(cow, query, ownerOf(cow)));

  async function mark(cows: readonly Animal[]) {
    setBusy(true);
    const made: Ulid[] = [];
    for (const cow of cows) made.push(...(await api.markStep([cow.id], job.left(cow))));
    setBusy(false);
    const who =
      cows.length === 1 && cows[0] !== undefined
        ? ownerCowLabel(cows[0], api.contacts)
        : `${cows.length} head`;
    show({
      message: `${job.label}: ${who} done`,
      tone: "success",
      action: { label: "Undo", onAct: () => void api.undoSteps(made) },
    });
  }

  return (
    <Section
      title={job.label}
      description={
        <>
          {job.late ? "Was due " : "Due "}
          {formatDay(job.dueOn)} · {job.cows.length} to catch
        </>
      }
      actions={
        <Button variant="primary" busy={busy} onClick={() => void mark(job.cows)}>
          All done
        </Button>
      }
    >
      {job.cows.length < SEARCH_FROM ? null : (
        <div className="mb-3">
          <TagSearch
            value={query}
            onChange={setQuery}
            count={job.cows.length}
            shown={listed.length}
          />
        </div>
      )}
      <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
        {listed.map((cow) => {
          const left = job.left(cow);
          return (
            <li
              key={cow.id}
              className="flex items-center justify-between gap-density px-density py-2"
            >
              <span className="flex items-center gap-3">
                <span className="flex overflow-hidden rounded-density border border-rule">
                  <EarTag animal={cow} />
                </span>
                {cow.ownership === "own" ? (
                  <Pill tone="identity">Ours</Pill>
                ) : (
                  // The owner's last name beside the tag: "Waller", for the Waller 52 cow.
                  <span className="text-sm font-semibold text-ink">
                    {ownerSurname(cow.ownerId, api.contacts) ?? ""}
                  </span>
                )}
                {left.length < job.steps.length ? (
                  <span className="text-sm text-muted">
                    still needs {left.map((step) => STEP_LABELS[step]).join(" and ")}
                  </span>
                ) : null}
              </span>
              <Button disabled={busy} onClick={() => void mark([cow])}>
                Done
              </Button>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function BreedJob({
  job,
  api,
}: {
  job: Extract<CatchJob<Animal>, { kind: "breed" }>;
  api: GroupApi;
}) {
  const { show } = useToast();

  async function bred(cow: Animal) {
    const result = await api.markBred(cow.id, new Date());
    if (!result.ok) {
      show({ message: `Could not mark ${ownerCowLabel(cow, api.contacts)} bred`, tone: "danger" });
      return;
    }
    show({
      message: `${ownerCowLabel(cow, api.contacts)} marked bred`,
      tone: "success",
      action: { label: "Undo", onAct: () => void api.undoBred(result.value.id) },
    });
  }

  const now = new Date();
  return (
    <>
      {breedingBatches(job.cows, now).map((batch) => (
        <Section
          key={batch.at.getTime()}
          title={`${batchLabel(batch.at, batch.late, now)}: ${batch.cows.length}`}
          description="Cows whose heats line up, bred in one go. Every cow is inside her window."
        >
          <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
            {batch.cows.map(({ cow, heat }) => (
              <li
                key={cow.id}
                className="flex items-center justify-between gap-density px-density py-2"
              >
                <span className="flex flex-col">
                  <span className="flex items-center gap-3">
                    <span className="flex overflow-hidden rounded-density border border-rule">
                      <EarTag animal={cow} />
                    </span>
                    {heat.standing ? (
                      <Pill tone="danger">Standing</Pill>
                    ) : (
                      <Pill tone="action">Patch</Pill>
                    )}
                  </span>
                  <span className="text-sm text-muted">First seen {formatTime(heat.first)}</span>
                </span>
                <Button variant="primary" onClick={() => void bred(cow)}>
                  Bred
                </Button>
              </li>
            ))}
          </ul>
        </Section>
      ))}
    </>
  );
}

function PickupJob({
  job,
  api,
}: {
  job: Extract<CatchJob<Animal>, { kind: "pickup" }>;
  api: GroupApi;
}) {
  const due = new Set(job.cows.map((cow) => cow.id));
  const drops = api.drops.filter(
    (drop) => drop.pickedUpOn === undefined && drop.animalIds.some((id) => due.has(id)),
  );

  // The drop-off whose pick-up sheet is open, if any.
  const [sheetFor, setSheetFor] = useState<Ulid | undefined>(undefined);
  const sheetDrop = drops.find((drop) => drop.id === sheetFor);

  return (
    <Section title="Pick up" description="Owners due back for their cattle.">
      <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
        {drops.map((drop) => {
          const owner = api.contacts.find((contact) => contact.id === drop.ownerId);
          const cows = job.cows.filter((cow) => drop.animalIds.includes(cow.id));
          return (
            <li
              key={drop.id}
              className="flex items-center justify-between gap-density px-density py-2"
            >
              <span className="flex flex-col">
                <span className="text-density font-semibold">{owner?.name ?? "Owner"}</span>
                <span className="text-sm text-muted">{cows.map(cowLabel).join(", ")}</span>
              </span>
              <Button variant="primary" onClick={() => setSheetFor(drop.id)}>
                Picked up
              </Button>
            </li>
          );
        })}
      </ul>
      {sheetDrop === undefined ? null : (
        <PickUpSheet api={api} drop={sheetDrop} onClose={() => setSheetFor(undefined)} />
      )}
    </Section>
  );
}
