"use client";

import { EarTag, matchesTag } from "@/app/_components/ear-tag";
import { SEARCH_FROM, TagSearch } from "@/app/_components/tag-search";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ComponentProps } from "react";

import { Button, StatusChip, useHashSearch } from "@galaxy-farm/ui";

import { logHeat, markBred, planBull, tickFeeding } from "@/app/(breeder)/breeder/_actions";
import type { BreederCow, BreederView } from "@/lib/breeder-store";
import { AfterMount } from "@/lib/device-clock";

import { BullPicker } from "./bull-picker";
import { batchLabel } from "@/app/(admin)/admin/cattle/group/_components/format";

/**
 * The breeder's page, in the order he works it: who to breed now, then
 * logging a heat by tag, then the group's feeding. Big type, plain words,
 * one tap for each thing.
 */

const PHASE_WORDS = {
  before: "Starts soon",
  cidr: "CIDRs in",
  heat_watch: "Watching for heat",
  breeding: "Breeding days",
  after: "Breeding done",
} as const;

function day(date: Date): string {
  return new Date(date).toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
}

function time(date: Date): string {
  return new Date(date).toLocaleString("en-US", {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * The breeding board. Drawn only after the device has mounted: heat batches
 * and "bred today" are read from this device's clock (see `AfterMount`).
 */
export function BreederScreen(props: ComponentProps<typeof BreederScreenBody>) {
  return (
    <AfterMount>
      <BreederScreenBody {...props} />
    </AfterMount>
  );
}

function BreederScreenBody({ view, unavailable }: { view: BreederView; unavailable: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const [said, setSaid] = useState<{ text: string; bad?: boolean } | undefined>(undefined);
  const [choosing, setChoosing] = useState<
    | {
        readonly id: string;
        readonly mode: "breed" | "plan";
        /** Where it was opened, so one cow never gets two pickers. */
        readonly from: "heat" | "visit" | "card";
      }
    | undefined
  >(undefined);

  const cow = view.cows.find((candidate) => candidate.id === picked);
  // Ours first, then each owner's bunch: two owners can both have a 12.
  const [query, setQuery] = useHashSearch("q");
  const byOwner = new Map<string, BreederView["cows"][number][]>();
  for (const c of view.cows) {
    if (
      !matchesTag(
        { tagNumber: c.tag, secondTag: c.secondTag, name: c.label },
        query,
        c.owner ?? (c.ours ? "ours" : ""),
      )
    ) {
      continue;
    }
    const key = c.owner ?? (c.ours ? "Ours" : "Theirs");
    byOwner.set(key, [...(byOwner.get(key) ?? []), c]);
  }
  const bands = [...byOwner].sort(([a], [b]) =>
    a === "Ours" ? -1 : b === "Ours" ? 1 : a.localeCompare(b),
  );
  const sireFor = (id: string) => view.cows.find((candidate) => candidate.id === id)?.sire;
  /** The customer's name for a cow on the roster; none for ours (they go by name). */
  const ownerOf = (id: string): string | undefined => {
    const found = view.cows.find((candidate) => candidate.id === id);
    return found === undefined || found.ours || found.owner === undefined ? undefined : found.owner;
  };
  const cowFor = (id: string): BreederCow | undefined =>
    view.cows.find((candidate) => candidate.id === id) ??
    view.visits.flatMap((visit) => visit.cows).find((candidate) => candidate.id === id);

  /** The bull picker for one cow, in place under her. */
  function picker(id: string, tag: string, from: "heat" | "visit" | "card") {
    if (choosing?.id !== id || choosing.from !== from) return null;
    const found = cowFor(id) ?? { id: id as BreederCow["id"], tag, label: tag };
    return (
      <BullPicker
        cow={found}
        tank={view.tank}
        mode={choosing.mode}
        pending={pending}
        onCancel={() => setChoosing(undefined)}
        onSubmit={(choice) =>
          choosing.mode === "plan"
            ? run(
                () => planBull({ animalId: id, ...choice }),
                choice.strawId === undefined ? `${tag}: plan taken off` : `${tag}: bull planned`,
              )
            : run(() => markBred({ animalId: id, ...choice }), `${tag} marked bred`)
        }
      />
    );
  }

  function run(action: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    start(async () => {
      const result = await action();
      setSaid(
        result.ok ? { text: done } : { text: result.error ?? "That did not save.", bad: true },
      );
      if (result.ok) {
        setPicked(undefined);
        setChoosing(undefined);
      }
      router.refresh();
    });
  }

  if (unavailable) {
    return (
      <p className="text-density text-ink">
        The group could not be loaded just now. Try again in a minute.
      </p>
    );
  }

  if (view.group === undefined) {
    return (
      <>
        <h1 className="text-ink">Breeding group</h1>
        <p className="text-density text-muted">There is no breeding group on right now.</p>
      </>
    );
  }

  const { group } = view;

  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-ink">{group.name}</h1>
        <p className="text-density text-muted">
          {group.phase === "before"
            ? "Starts soon"
            : `Day ${group.day}: ${PHASE_WORDS[group.phase]}`}
        </p>
      </header>

      {said === undefined ? null : (
        <p
          role="status"
          className={`rounded-density border-2 p-density text-density font-semibold ${
            said.bad === true ? "border-danger text-danger" : "border-calm text-calm"
          }`}
        >
          {said.text}
        </p>
      )}

      <section className="flex flex-col gap-3" aria-labelledby="needs-bred">
        <h2 id="needs-bred" className="text-ink">
          Needs bred
        </h2>
        {view.needsBred.length === 0 ? (
          <p className="text-density text-muted">Nobody in heat right now.</p>
        ) : (
          <div className="flex flex-col gap-4">
            {[
              ...new Set(
                view.needsBred.map((hot) => batchLabel(hot.batchAt, hot.late, new Date())),
              ),
            ].map((heading) => (
              <div key={heading} className="flex flex-col gap-2">
                <h3 className="text-density font-semibold text-ink" suppressHydrationWarning>
                  {heading}
                </h3>
                <ul className="flex flex-col gap-3">
                  {view.needsBred
                    .filter((hot) => batchLabel(hot.batchAt, hot.late, new Date()) === heading)
                    .map((hot) => (
                      <li key={hot.id} className="flex flex-col gap-2">
                        <div className="flex flex-col gap-3 rounded-density border-2 border-heat bg-heat-tint p-density">
                          <span className="flex flex-col">
                            {ownerOf(hot.id) === undefined ? null : (
                              <span data-owner className="text-density font-semibold text-ink">
                                {ownerOf(hot.id)}
                              </span>
                            )}
                            <span className="font-heading text-3xl font-semibold tabular-nums">
                              {hot.label}
                            </span>
                            <span className="text-density text-ink">
                              {hot.standing ? "Seen standing" : "Heat patch"} {time(hot.firstSeen)}
                            </span>
                            {sireFor(hot.id) === undefined ? null : (
                              <span className="text-density text-ink">To {sireFor(hot.id)}</span>
                            )}
                          </span>
                          {choosing?.id === hot.id && choosing.from === "heat" ? null : (
                            <Button
                              variant="primary"
                              className="!min-h-[3.75rem] w-full text-lg"
                              disabled={pending}
                              aria-label={`Bred: ${hot.label}`}
                              onClick={() =>
                                setChoosing({ id: hot.id, mode: "breed", from: "heat" })
                              }
                            >
                              Bred
                            </Button>
                          )}
                        </div>
                        {picker(hot.id, hot.label, "heat")}
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        )}
        {view.watch.length === 0 ? null : (
          <p className="text-density text-muted">
            Still to watch: <span className="text-ink">{view.watch.join(", ")}</span>
          </p>
        )}
      </section>

      {view.visits.map((visit) => (
        <section
          key={visit.id}
          className="flex flex-col gap-3"
          aria-labelledby={`visit-${visit.id}`}
        >
          <h2 id={`visit-${visit.id}`} className="text-ink">
            At {visit.owner}&apos;s, {day(visit.on)}
          </h2>
          {visit.site === undefined ? null : <p className="text-density text-ink">{visit.site}</p>}
          <ul className="flex flex-col gap-3">
            {visit.cows.map((away) => (
              <li key={away.id} className="flex flex-col gap-2">
                <div className="flex flex-col gap-3 rounded-density border-2 border-rule bg-panel p-density">
                  <span className="flex flex-col">
                    <span className="font-heading text-3xl font-semibold tabular-nums">
                      {away.label}
                    </span>
                    {away.sire === undefined ? null : (
                      <span className="text-density text-ink">To {away.sire}</span>
                    )}
                  </span>
                  {away.done ? (
                    <span className="text-density font-semibold text-calm">Bred</span>
                  ) : choosing?.id === away.id && choosing.from === "visit" ? null : (
                    <Button
                      variant="primary"
                      className="!min-h-[3.75rem] w-full text-lg"
                      disabled={pending}
                      aria-label={`Bred: ${away.label}`}
                      onClick={() => setChoosing({ id: away.id, mode: "breed", from: "visit" })}
                    >
                      Bred
                    </Button>
                  )}
                </div>
                {picker(away.id, away.label, "visit")}
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="flex flex-col gap-3" aria-labelledby="log-heat">
        <h2 id="log-heat" className="text-ink">
          Log a heat
        </h2>
        <p className="text-density text-muted">Tap her tag, then say what you saw.</p>
        <div className="flex flex-col gap-4">
          {view.cows.length < SEARCH_FROM ? null : (
            <TagSearch
              value={query}
              onChange={setQuery}
              count={view.cows.length}
              shown={bands.reduce((sum, [, cows]) => sum + cows.length, 0)}
            />
          )}
          {bands.map(([owner, cows]) => (
            <div key={owner} className="flex flex-col gap-2">
              <h3 className="text-density font-semibold text-muted">
                {owner} <span className="font-normal tabular-nums">· {cows.length}</span>
              </h3>
              <ul className="flex flex-col gap-2">
                {cows.map((candidate) => {
                  const chosen = candidate.id === picked;
                  // In words as well as color, for sun glare and color blindness.
                  const state =
                    candidate.heat === "standing"
                      ? { kind: "heat" as const, label: "Standing" }
                      : candidate.heat === "patch"
                        ? { kind: "heat" as const, label: "Heat" }
                        : candidate.done
                          ? { kind: "done" as const, label: "Bred" }
                          : undefined;
                  const named = candidate.ours || candidate.owner === undefined;
                  return (
                    <li key={candidate.id}>
                      <button
                        type="button"
                        aria-pressed={chosen}
                        aria-label={`${candidate.label}${candidate.secondTag === undefined ? "" : ` and ${candidate.secondTag}`}${state === undefined ? "" : `, ${state.label}`}`}
                        onClick={() => setPicked(chosen ? undefined : candidate.id)}
                        className={[
                          "flex min-h-[4.5rem] w-full items-center gap-3 border-2 bg-panel px-3 py-2 text-left text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action",
                          chosen
                            ? "border-action ring-4 ring-action/40"
                            : candidate.heat === "standing"
                              ? "border-danger"
                              : candidate.heat === "patch"
                                ? "border-action"
                                : candidate.done
                                  ? "border-rule opacity-60"
                                  : "border-edge",
                        ].join(" ")}
                      >
                        <span className="flex w-24 shrink-0 justify-center">
                          <EarTag
                            size="md"
                            animal={{
                              tagNumber: candidate.tag,
                              tagColor: candidate.tagColor,
                              secondTag: candidate.secondTag,
                              secondTagColor: candidate.secondTagColor,
                            }}
                          />
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          {named ? (
                            candidate.label === candidate.tag ? null : (
                              <span className="truncate text-lg font-semibold">
                                {candidate.label}
                              </span>
                            )
                          ) : (
                            <>
                              <span data-owner className="truncate text-lg font-semibold">
                                {candidate.owner}
                              </span>
                              <span className="truncate text-sm text-muted">{candidate.tag}</span>
                            </>
                          )}
                        </span>
                        {chosen ? (
                          <StatusChip kind="info" label="Picked" className="shrink-0" />
                        ) : state === undefined ? null : (
                          <StatusChip kind={state.kind} label={state.label} className="shrink-0" />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
        {cow === undefined ? null : (
          <div className="flex flex-col gap-2 rounded-density border-2 border-action bg-panel p-density">
            <p className="font-heading text-3xl font-semibold">{cow.label}</p>
            <p className="text-density text-ink">
              {cow.sire === undefined ? "No bull planned yet." : `Planned: ${cow.sire}`}
            </p>
            <Button
              variant="primary"
              block
              disabled={pending}
              onClick={() =>
                run(
                  () => logHeat({ animalId: cow.id, standing: true }),
                  `${cow.label}: standing heat logged`,
                )
              }
            >
              Seen standing
            </Button>
            <Button
              block
              disabled={pending}
              onClick={() =>
                run(
                  () => logHeat({ animalId: cow.id, standing: false }),
                  `${cow.label}: heat patch logged`,
                )
              }
            >
              Heat patch rubbed
            </Button>
            <Button
              block
              disabled={pending}
              onClick={() => setChoosing({ id: cow.id, mode: "breed", from: "card" })}
            >
              Bred her
            </Button>
            <Button
              block
              disabled={pending}
              onClick={() => setChoosing({ id: cow.id, mode: "plan", from: "card" })}
            >
              {cow.sire === undefined ? "Plan her bull" : "Change her bull"}
            </Button>
            {picker(cow.id, cow.label, "card")}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="feed">
        <h2 id="feed" className="text-ink">
          Feed
        </h2>
        {view.feedings.length === 0 ? (
          <p className="text-density text-muted">No feeding set up for the group today.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {view.feedings.map((feeding) => (
              <li
                key={feeding.key}
                className="flex flex-wrap items-center justify-between gap-3 rounded-density border-2 border-rule bg-panel p-density"
              >
                <span className="flex flex-col">
                  <span className="text-density font-semibold text-ink">{feeding.title}</span>
                  {feeding.detail === undefined ? null : (
                    <span className="text-density text-muted">{feeding.detail}</span>
                  )}
                </span>
                <Button
                  variant={feeding.done ? "ghost" : "primary"}
                  disabled={pending}
                  onClick={() =>
                    run(
                      () => tickFeeding({ key: feeding.key, done: !feeding.done }),
                      feeding.done ? "Feeding un-ticked" : "Fed",
                    )
                  }
                >
                  {feeding.done ? "Fed. Undo" : "Fed them"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
