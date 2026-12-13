"use client";

import { EarTag, matchesTag } from "@/app/_components/ear-tag";
import { SEARCH_FROM, TagSearch } from "@/app/_components/tag-search";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ComponentProps } from "react";

import {
  Button,
  buttonClass,
  Callout,
  Modal,
  StatusChip,
  useHashSearch,
  useToast,
} from "@galaxy-farm/ui";

import {
  logHeat,
  markBred,
  planBull,
  tickFeeding,
  undoBred,
  undoHeat,
} from "@/app/(breeder)/breeder/_actions";
import type { BreederCow, BreederView } from "@/lib/breeder-store";
import { TryAgain } from "@/app/_components/keep-last-good";
import { AfterMount } from "@/lib/device-clock";
import { useLastGood } from "@/lib/use-last-good";

import { BullPicker, planBefore } from "./bull-picker";
import { batchLabel } from "@/app/(admin)/admin/cattle/group/_components/format";

/**
 * The breeder's page, in the order he works it: who to breed now, then
 * logging a heat by tag, then the group's feeding. Big type, plain words,
 * one tap for each thing. The feed shelf, the house list and the way to the
 * groups sit around it in `SimpleFrame`.
 *
 * Tapping a tag opens her choices in a sheet at the bottom of the screen,
 * where his thumb is, and "Bred" opens the bull list the same way (audit G1).
 * What he did is confirmed in a toast at the bottom edge, with Undo for a heat
 * (G2). A row is her tag and the one name the farm calls her by; her owner is
 * the heading over the bunch (G3).
 */

export const PHASE_WORDS = {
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

function BreederScreenBody({
  view: latest,
  unavailable,
}: {
  view: BreederView;
  unavailable: boolean;
}) {
  const router = useRouter();
  const { show } = useToast();
  // A read that failed keeps the group he was working: each write reads the
  // page again, and one of those reads running out of time must not take the
  // cows off the screen under his thumb.
  const view = useLastGood(latest, unavailable);
  const stale =
    unavailable && view !== latest ? (
      <Callout tone="neutral" title="Could not read the group again" actions={<TryAgain />}>
        This is what was read last.
      </Callout>
    ) : null;
  /**
   * Writes on their way to the farm and back: every button waits on this and
   * nothing here reads a transition's `pending`. That flag also covers the
   * page being read again afterwards, and with a quick Undo two of those reads
   * overlap: the page was seen in the browser to stay busy for good after the
   * last answer had landed, one run in several (2026-12-12). A count, because
   * an Undo can start before the save it follows has answered.
   */
  const [writes, setWrites] = useState(0);
  const saving = writes > 0;
  // One sheet at a time: her heat choices, or the bull list for breeding or planning.
  const [sheet, setSheet] = useState<
    | { readonly kind: "heat"; readonly id: string }
    | { readonly kind: "bull"; readonly id: string; readonly mode: "breed" | "plan" }
    | undefined
  >(undefined);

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
  const sheetCow = sheet === undefined ? undefined : cowFor(sheet.id);

  /**
   * Do it, say so at the bottom edge, and close the sheet. `undo` is offered on
   * the confirmation when the thing done can be taken back.
   */
  function run<R extends { ok: boolean; error?: string }>(
    action: () => Promise<R>,
    done: string,
    undo?: (result: R) => (() => Promise<{ ok: boolean; error?: string }>) | undefined,
  ) {
    // The sheet this write came from, if any: the only one its answer may close.
    const from = sheet;
    setWrites((count) => count + 1);
    void (async () => {
      const result = await action().catch(
        () => ({ ok: false, error: "No signal. Try again in a moment." }) as R,
      );
      setWrites((count) => count - 1);
      if (!result.ok) {
        show({ message: result.error ?? "That did not save.", tone: "danger" });
        router.refresh();
        return;
      }
      // An Undo coming back must not close a sheet opened since it was tapped.
      setSheet((now) => (now === from ? undefined : now));
      const back = undo?.(result);
      show({
        message: done,
        tone: "success",
        ...(back === undefined
          ? {}
          : { action: { label: "Undo", onAct: () => run(back, "Taken back") } }),
      });
      // No refresh here: each of these actions revalidates this page, so its
      // answer already carries the fresh one, and asking again read the whole
      // group a second time down the server's one database connection.
    })();
  }

  function heat(cow: BreederCow, standing: boolean) {
    run(
      () => logHeat({ animalId: cow.id, standing }),
      `${cow.label}: ${standing ? "standing heat" : "heat patch"} logged`,
      (result) => {
        const id = result.id;
        return id === undefined ? undefined : () => undoHeat({ heatId: id });
      },
    );
    // Her "Breed at" card lands at the top of the page: bring it into view.
    document.getElementById("needs-bred")?.scrollIntoView?.({ block: "start", behavior: "smooth" });
  }

  if (unavailable && view === latest) {
    return <Callout tone="danger" title="Could not load the group" actions={<TryAgain />} />;
  }

  if (view.group === undefined) {
    return (
      <>
        {stale}
        <h1 className="text-ink">Breeding group</h1>
        <p className="text-density text-muted">There is no breeding group on right now.</p>
        {/* He can start the next one himself (Eli, 2026-12-10). */}
        <Link href="/breeder/groups" className={buttonClass("primary", { block: true })}>
          Set up a group
        </Link>
      </>
    );
  }

  const { group } = view;
  const batches = [
    ...new Set(view.needsBred.map((hot) => batchLabel(hot.batchAt, hot.late, new Date()))),
  ];

  return (
    <>
      {stale}
      <header className="flex flex-col gap-1">
        <h1 className="text-ink">{group.name}</h1>
        <p className="text-density text-muted">
          {group.phase === "before"
            ? "Starts soon"
            : `Day ${group.day}: ${PHASE_WORDS[group.phase]}`}
        </p>
      </header>

      {/* The rest of the catch list (AI-R1): the shots and pick-ups due, so the
          catch pen is filled once. Breeding is the section under it. */}
      {(view.catches ?? []).map((job) => (
        <section key={job.key} className="flex flex-col gap-2" aria-labelledby={`catch-${job.key}`}>
          <h2 id={`catch-${job.key}`} className="text-ink">
            {job.label}
            {job.late ? <span className="text-danger"> · late</span> : null}
          </h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {job.cows.map((cow) => (
              <li key={cow.id} className="flex flex-col items-center gap-1 text-center">
                <EarTag size="md" animal={cow.tile} />
                <span className="text-density font-semibold text-ink">{cow.label}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {/* One heading a card: "Breed now" or "Breed at 10:00 PM today" says it
          needs bred, so "Needs bred" is only said when nobody does. */}
      <section id="needs-bred" className="flex scroll-mt-4 flex-col gap-3" aria-label="Needs bred">
        {view.needsBred.length === 0 ? (
          <>
            <h2 className="text-ink">Needs bred</h2>
            <p className="text-density text-muted">Nobody in heat right now.</p>
          </>
        ) : (
          <div className="flex flex-col gap-4">
            {batches.map((heading) => (
              <div key={heading} className="flex flex-col gap-2">
                <h2 className="text-ink" suppressHydrationWarning>
                  {heading}
                </h2>
                <ul className="flex flex-col gap-3">
                  {view.needsBred
                    .filter((hot) => batchLabel(hot.batchAt, hot.late, new Date()) === heading)
                    .map((hot) => (
                      <li
                        key={hot.id}
                        className="flex flex-col gap-3 rounded-density border-2 border-heat bg-heat-tint p-density"
                      >
                        <span className="flex items-start gap-3">
                          <span className="flex w-24 shrink-0 justify-center">
                            <EarTag size="md" animal={hot.tile} />
                          </span>
                          <span className="flex min-w-0 flex-col">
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
                        </span>
                        <Button
                          variant="primary"
                          className="!min-h-[3.75rem] w-full text-lg"
                          disabled={saving}
                          aria-label={`Bred: ${hot.label}`}
                          onClick={() => setSheet({ kind: "bull", id: hot.id, mode: "breed" })}
                        >
                          Bred
                        </Button>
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
              <li
                key={away.id}
                className="flex flex-col gap-3 rounded-density border-2 border-rule bg-panel p-density"
              >
                <span className="flex items-start gap-3">
                  <span className="flex w-24 shrink-0 justify-center">
                    <EarTag size="md" animal={away.tile} />
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="font-heading text-3xl font-semibold tabular-nums">
                      {away.label}
                    </span>
                    {away.sire === undefined ? null : (
                      <span className="text-density text-ink">To {away.sire}</span>
                    )}
                  </span>
                </span>
                {away.done ? (
                  <span className="text-density font-semibold text-calm">Bred</span>
                ) : (
                  <Button
                    variant="primary"
                    className="!min-h-[3.75rem] w-full text-lg"
                    disabled={saving}
                    aria-label={`Bred: ${away.label}`}
                    onClick={() => setSheet({ kind: "bull", id: away.id, mode: "breed" })}
                  >
                    Bred
                  </Button>
                )}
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
                  const chosen = sheet?.id === candidate.id;
                  // In words as well as color, for sun glare and color blindness.
                  const state =
                    candidate.heat === "standing"
                      ? { kind: "heat" as const, label: "Standing" }
                      : candidate.heat === "patch"
                        ? { kind: "heat" as const, label: "Heat" }
                        : candidate.done
                          ? { kind: "done" as const, label: "Bred" }
                          : undefined;
                  return (
                    <li key={candidate.id}>
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        aria-label={`${candidate.label}${candidate.secondTag === undefined ? "" : ` and ${candidate.secondTag}`}${state === undefined ? "" : `, ${state.label}`}`}
                        onClick={() => setSheet({ kind: "heat", id: candidate.id })}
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
                          <EarTag size="md" animal={candidate.tile} />
                        </span>
                        {/* One line: the name the "Breed now" card and her sheet
                            call her by. Her owner is the heading above, and her
                            tag is the tile, so neither is said again. */}
                        <span className="min-w-0 flex-1 truncate text-lg font-semibold">
                          {candidate.label === candidate.tag ? "" : candidate.label}
                        </span>
                        {state === undefined ? null : (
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
      </section>

      {/* No feeding set up is nothing for him to do, so nothing is said of it. */}
      {view.feedings.length === 0 ? null : (
        <section className="flex flex-col gap-3" aria-labelledby="feed">
          <h2 id="feed" className="text-ink">
            Feed
          </h2>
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
                  disabled={saving}
                  onClick={() =>
                    run(
                      () => tickFeeding({ key: feeding.key, done: !feeding.done }),
                      feeding.done ? "Feeding un-ticked" : "Fed",
                      () => () => tickFeeding({ key: feeding.key, done: feeding.done }),
                    )
                  }
                >
                  {feeding.done ? "Fed. Undo" : "Fed them"}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {sheet?.kind === "heat" && sheetCow !== undefined ? (
        <Modal
          title={sheetCow.label}
          description={
            sheetCow.sire === undefined ? "No bull planned yet." : `Planned: ${sheetCow.sire}`
          }
          onClose={() => setSheet(undefined)}
        >
          <Button
            variant="primary"
            block
            className="!min-h-[3.75rem] text-lg"
            busy={saving}
            onClick={() => heat(sheetCow, true)}
          >
            Seen standing
          </Button>
          <Button block disabled={saving} onClick={() => heat(sheetCow, false)}>
            Heat patch rubbed
          </Button>
          <Button
            block
            disabled={saving}
            onClick={() => setSheet({ kind: "bull", id: sheetCow.id, mode: "breed" })}
          >
            Bred her
          </Button>
          <Button
            block
            disabled={saving}
            onClick={() => setSheet({ kind: "bull", id: sheetCow.id, mode: "plan" })}
          >
            {sheetCow.sire === undefined ? "Plan her bull" : "Change her bull"}
          </Button>
        </Modal>
      ) : null}

      {sheet?.kind === "bull" && sheetCow !== undefined ? (
        <Modal
          // Keyed by cow and purpose, so the picker starts from her own plan.
          key={`${sheet.id}-${sheet.mode}`}
          title={sheet.mode === "plan" ? `Bull for ${sheetCow.label}` : `Breed ${sheetCow.label}`}
          onClose={() => setSheet(undefined)}
        >
          <BullPicker
            cow={sheetCow}
            tank={view.tank}
            mode={sheet.mode}
            pending={saving}
            onCancel={() => setSheet(undefined)}
            onSubmit={(choice) =>
              sheet.mode === "plan"
                ? run(
                    () => planBull({ animalId: sheet.id, ...choice }),
                    choice.strawId === undefined
                      ? `${sheetCow.label}: plan taken off`
                      : `${sheetCow.label}: bull planned`,
                    () => {
                      const before = planBefore(sheetCow);
                      return before === undefined
                        ? undefined
                        : () => planBull({ animalId: sheet.id, ...before });
                    },
                  )
                : run(
                    () => markBred({ animalId: sheet.id, ...choice }),
                    `${sheetCow.label} marked bred`,
                    (result) => {
                      const id = result.ok ? result.id : undefined;
                      return id === undefined
                        ? undefined
                        : () => undoBred({ breedingId: id, drew: result.drew === true });
                    },
                  )
            }
          />
        </Modal>
      ) : null}
    </>
  );
}
