"use client";

import Link from "next/link";
import { useState } from "react";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/ssr";

import { Button, Pill, Select, StatusChip, TextInput } from "@galaxy-farm/ui";
import {
  breedChoices,
  matchesBreed,
  reviveRegistryAnimal,
  UNKNOWN_BREED,
  type ExternalAnimal,
  type RankedSire,
  type RegistryAnimal,
} from "@galaxy-farm/module-cattle";

import { Pane, PICK_LIST } from "@/app/(admin)/admin/breeding/_components/pane";
import { onFileMatch, sireFlag } from "@/app/(admin)/admin/breeding/_components/workspace-logic";

import { REGISTRY_NOT_SET_UP, registryAvailable } from "@/lib/registry-availability";
import { sireValue } from "@/lib/sires";

/**
 * Step two: the bulls, already screened for this cow (Eli, 2026-12-02).
 *
 * One list, in the order worth trying: the owner's own straws for a
 * customer's cow, then our tanks, then bulls on file we would have to buy
 * semen from. Inside each, a bull tested clean comes before one with nothing
 * on file. Carriers and close kin are not in the list at all — they sit
 * folded at the bottom with the reason each one is out, so "where is Black
 * Hawk?" always has an answer and can never be planned.
 *
 * The catalog search stays for a bull not on file yet. A result has to be
 * brought across first, because kinship and defects are read off the
 * pedigree, and a bull with none here would look clean only because nobody
 * looked.
 */

/**
 * Bulls on file start folded to the best few. Most ancestors on file are
 * grandsires nobody can buy semen from, and a list of ninety of them would
 * bury the handful worth considering.
 */
const ON_FILE_SHOWN = 5;

interface Found {
  readonly found: readonly RegistryAnimal[];
  readonly total: number;
  /** False when the catalog is not connected on this server. */
  readonly available?: boolean;
}

function strawText(sire: RankedSire): string {
  const lines = sire.candidate.straws;
  if (lines.length === 0) return sire.candidate.origin === "bull" ? "Bull here" : "On the papers";
  const where = lines
    .filter((line) => line.strawsOnHand > 0)
    .map((line) => line.location)
    .filter((location): location is string => location !== undefined);
  if (sire.strawsOnHand === 0) return "None left in the tank";
  return where.length === 0 ? "In the tank" : where.join("; ");
}

function StandingChip({ sire }: { readonly sire: RankedSire }) {
  // The word and the icon come from the status chip; the color is the same as
  // the stripe on the row, so a sire reads the same wherever he appears.
  if (sire.standing === "blocked") return <StatusChip kind="danger" label="Blocked" />;
  if (sire.standing === "pick") return <StatusChip kind="done" label="Tested clean" />;
  // Not proven is the usual case, so it is said once above the list and only
  // the exceptions carry a chip (audit B22).
  return null;
}

/**
 * What the unproven bulls in the list have in common, to say once above them:
 * nineteen rows each reading "Not proven. Not tested free of TH, PHA, DS" said
 * one thing nineteen times (audit B22).
 */
export function sharedCautions(sires: readonly RankedSire[]): readonly string[] {
  const unproven = sires.filter((sire) => sire.standing === "unproven");
  const [first, ...rest] = unproven;
  if (first === undefined || rest.length === 0) return [];
  return first.cautions.filter((caution) => rest.every((sire) => sire.cautions.includes(caution)));
}

/** The one line above the list: how many are not proven, and what they share. */
export function provenLine(sires: readonly RankedSire[]): string | undefined {
  const unproven = sires.filter((sire) => sire.standing === "unproven").length;
  if (unproven === 0) return undefined;
  const shared = sharedCautions(sires);
  const all = unproven === sires.length;
  const count = all
    ? unproven === 1
      ? "This bull is not proven."
      : "None of these bulls is proven."
    : `${unproven} of ${sires.length} are not proven; the tested ones are marked.`;
  if (shared.length === 0) return count;
  return `${count} ${all ? "Every one" : "Every unproven one"}: ${shared.join(". ")}.`;
}

const STRIPE: Record<RankedSire["standing"], string> = {
  pick: "before:bg-calm",
  unproven: "before:bg-action",
  blocked: "before:bg-danger",
};

function SireRow({
  sire,
  selected,
  onPick,
  said = [],
}: {
  readonly sire: RankedSire;
  readonly selected: boolean;
  readonly onPick: () => void;
  /** Cautions already said once above the list, left off his row. */
  readonly said?: readonly string[];
}) {
  const blocked = sire.standing === "blocked";
  const notes = blocked
    ? sire.problems
    : sire.cautions.filter((caution) => !said.includes(caution));
  const body = (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate text-base font-semibold text-ink">{sire.candidate.name}</span>
          {sire.ownersOwn ? <Pill tone="identity">Their semen</Pill> : null}
        </span>
        <span className="truncate text-sm text-muted">
          {[sire.candidate.breeds.join(", ") || "Breed unknown", strawText(sire)].join(", ")}
        </span>
        {sire.standing === "unproven" && notes.length === 0 ? null : (
          <span className="flex flex-wrap items-center gap-2">
            <StandingChip sire={sire} />
            {notes.length === 0 ? null : (
              <span className={`text-sm ${blocked ? "text-danger" : "text-muted"}`}>
                {notes.join(". ")}
              </span>
            )}
          </span>
        )}
      </span>
      {sire.inTank ? (
        <span className="flex shrink-0 flex-col items-end leading-none">
          <span className="text-2xl font-bold tabular-nums text-ink">{sire.strawsOnHand}</span>
          <span className="pt-1 text-xs text-muted">
            {sire.strawsOnHand === 1 ? "straw" : "straws"}
          </span>
        </span>
      ) : null}
    </>
  );

  const shell =
    "relative flex w-full items-center gap-3 py-3 pl-5 pr-4 text-left " +
    "before:absolute before:inset-y-2 before:left-0 before:w-1.5 before:rounded-r-full " +
    STRIPE[sire.standing];

  return (
    <li className="border-t border-rule first:border-t-0">
      {blocked ? (
        <div className={`${shell} opacity-80`}>{body}</div>
      ) : (
        <button
          type="button"
          aria-pressed={selected}
          aria-label={sire.candidate.name}
          onClick={onPick}
          className={
            shell +
            " focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action " +
            (selected ? "bg-raised shadow-[inset_0_0_0_2px_var(--gf-action)]" : "hover:bg-canvas")
          }
        >
          {body}
        </button>
      )}
    </li>
  );
}

export function SirePane({
  cowName,
  ranked,
  gaps,
  outsiders,
  selected,
  onPick,
}: {
  readonly cowName: string | undefined;
  readonly ranked: readonly RankedSire[];
  /** What her own pedigree lacks, said once above the list. */
  readonly gaps: readonly string[];
  readonly outsiders: readonly ExternalAnimal[];
  readonly selected: string | undefined;
  readonly onPick: (key: string) => void;
}) {
  const [breed, setBreed] = useState<string | undefined>();
  const [find, setFind] = useState("");
  const [catalog, setCatalog] = useState(false);
  const [allOnFile, setAllOnFile] = useState(false);
  const [text, setText] = useState("");
  const [result, setResult] = useState<Found | undefined>();
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | undefined>();
  /** The catalog is not connected on this server: a plain notice, not an error. */
  const [unavailable, setUnavailable] = useState(false);

  const breeds = breedChoices(ranked);
  const hasUnknown = ranked.some((sire) => sire.candidate.breeds.length === 0);
  const needle = find.trim().toLowerCase();
  const shown = ranked.filter(
    (sire) =>
      matchesBreed(sire, breed) &&
      (needle === "" || sire.candidate.name.toLowerCase().includes(needle)),
  );
  const open = shown.filter((sire) => sire.standing !== "blocked");
  const tank = open.filter((sire) => sire.inTank);
  const elsewhere = open.filter((sire) => !sire.inTank);
  const blocked = shown.filter((sire) => sire.standing === "blocked");
  const said = sharedCautions(open);
  const proven = provenLine(open);
  const breedOptions = [...breeds, ...(hasUnknown ? [UNKNOWN_BREED] : [])];

  async function search(event: React.FormEvent) {
    event.preventDefault();
    if (text.trim() === "") return;
    setSearching(true);
    setError(undefined);
    setUnavailable(false);
    try {
      // Bulls only, at the source: a cow in a sire list is how a cow ends up
      // in a sire slot.
      const query = new URLSearchParams({ text: text.trim(), sex: "male", limit: "25" });
      const response = await fetch(`/api/registry/search?${query.toString()}`);
      const body = (await response.json()) as Found & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "That search did not work.");
      if (!registryAvailable(body)) {
        setResult(undefined);
        setUnavailable(true);
        return;
      }
      setResult({ ...body, found: body.found.map(reviveRegistryAnimal) });
    } catch (caught) {
      setResult(undefined);
      setError(caught instanceof Error ? caught.message : "That search did not work.");
    } finally {
      setSearching(false);
    }
  }

  const section = (
    title: string,
    sires: readonly RankedSire[],
    empty: string,
    count: number = sires.length,
  ) => (
    <section aria-label={title} className="flex flex-col">
      <h3 className="flex items-baseline justify-between border-t border-rule bg-canvas px-4 py-2 text-sm font-semibold text-ink">
        {title}
        <span className="font-normal text-muted">{count}</span>
      </h3>
      {sires.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="flex flex-col">
          {sires.map((sire) => (
            <SireRow
              key={sire.candidate.key}
              sire={sire}
              selected={selected === sire.candidate.key}
              onPick={() => onPick(sire.candidate.key)}
              said={said}
            />
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <Pane
      label="Pick a sire"
      title={cowName === undefined ? "2 · Pick a sire" : `2 · Pick a sire for ${cowName}`}
      line="Screened for defects and kinship. Our tanks first."
    >
      <div className="grid gap-3 px-4 py-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
        {/* One select, not fourteen chips in five rows (audit B22). With one
            breed on file there is nothing to choose between. */}
        {breedOptions.length < 2 ? null : (
          <Select
            label="Breed"
            hideLabel
            value={breed ?? ""}
            onChange={(event) =>
              setBreed(event.target.value === "" ? undefined : event.target.value)
            }
            placeholder="All breeds"
            placeholderChoosable
            options={breedOptions.map((entry) => ({ value: entry, label: entry }))}
          />
        )}
        <TextInput
          label="Find a bull"
          hideLabel
          placeholder="Find a bull by name"
          className={breedOptions.length < 2 ? "sm:col-span-2" : ""}
          value={find}
          onChange={(event) => setFind(event.target.value)}
        />
      </div>

      {gaps.length === 0 ? null : (
        <p className="border-t border-rule bg-action/10 px-4 py-2 text-sm text-ink">
          {gaps.join(" ")}
        </p>
      )}
      {proven === undefined ? null : (
        <p className="border-t border-rule px-4 py-2 text-sm text-muted">{proven}</p>
      )}

      <div className={PICK_LIST}>
        {section("In our tanks", tank, "No straws in the tanks match.")}
        {section(
          "Bulls on file",
          allOnFile || needle !== "" ? elsewhere : elsewhere.slice(0, ON_FILE_SHOWN),
          "No other bulls on file match.",
          elsewhere.length,
        )}
        {allOnFile || needle !== "" || elsewhere.length <= ON_FILE_SHOWN ? null : (
          <button
            type="button"
            onClick={() => setAllOnFile(true)}
            className="flex min-h-target w-full items-center px-4 text-sm font-medium text-action hover:bg-canvas"
          >
            Show all {elsewhere.length} bulls on file
          </button>
        )}
        {blocked.length === 0 ? null : (
          <details className="border-t border-rule">
            <summary className="flex min-h-target cursor-pointer items-center justify-between px-4 text-sm font-semibold text-danger">
              Blocked for {cowName ?? "this cow"}
              <span className="font-normal">{blocked.length}</span>
            </summary>
            <ul aria-label="Blocked bulls" className="flex flex-col">
              {blocked.map((sire) => (
                <SireRow key={sire.candidate.key} sire={sire} selected={false} onPick={() => {}} />
              ))}
            </ul>
          </details>
        )}

        <div className="border-t border-rule">
          {catalog ? (
            <div className="flex flex-col">
              <form
                role="search"
                onSubmit={(event) => void search(event)}
                className="flex items-end gap-2 px-4 py-3"
              >
                <span className="min-w-0 flex-1">
                  <TextInput
                    label="Name or registration"
                    hideLabel
                    placeholder="Name or registration"
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                  />
                </span>
                <Button type="submit" busy={searching}>
                  Search
                </Button>
              </form>
              {unavailable ? (
                <p className="px-4 pb-3 text-sm text-muted">{REGISTRY_NOT_SET_UP}</p>
              ) : null}
              {error === undefined ? null : (
                <p role="alert" className="px-4 pb-3 text-sm text-danger">
                  {error}
                </p>
              )}
              {result === undefined ? null : result.found.length === 0 ? (
                <p className="border-t border-rule px-4 py-3 text-sm text-muted">No bulls match.</p>
              ) : (
                <ul aria-label="Catalog results" className="flex flex-col border-t border-rule">
                  {result.found.map((animal) => {
                    const match = onFileMatch(animal, outsiders);
                    const line = [`${animal.association} ${animal.regNumber}`, animal.color]
                      .filter(Boolean)
                      .join(", ");
                    const key = match === undefined ? undefined : sireValue("external", match.id);
                    return (
                      <li
                        key={`${animal.association}:${animal.regNumber}`}
                        className="flex min-h-[58px] items-center gap-3 border-t border-rule px-4 py-2 first:border-t-0"
                      >
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="truncate font-semibold text-ink">
                            {match?.name ?? animal.name}
                          </span>
                          <span className="truncate text-sm text-muted">{line}</span>
                        </span>
                        {key === undefined ? (
                          <Link
                            href={`/admin/cattle/catalog?text=${encodeURIComponent(animal.regNumber)}`}
                            className="inline-flex min-h-target shrink-0 items-center text-sm font-medium text-action underline"
                          >
                            Bring across
                          </Link>
                        ) : (
                          <span className="flex shrink-0 items-center gap-2">
                            {(() => {
                              const flag = sireFlag(match?.geneticTests ?? []);
                              return flag === undefined ? null : (
                                <Pill tone={flag.tone}>{flag.label}</Pill>
                              );
                            })()}
                            <Button aria-pressed={selected === key} onClick={() => onPick(key)}>
                              {selected === key ? "Picked" : "Pick"}
                            </Button>
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              {result === undefined || result.total <= result.found.length ? null : (
                <p className="border-t border-rule px-4 py-3 text-sm text-muted">
                  Showing {result.found.length} of {result.total}. Narrow the search to see the
                  rest.
                </p>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setCatalog(true)}
              className="flex min-h-target w-full items-center gap-2 px-4 text-sm font-medium text-action hover:bg-canvas"
            >
              <MagnifyingGlass aria-hidden weight="bold" className="h-4 w-4" />
              Search the breed catalogs
            </button>
          )}
        </div>
      </div>
    </Pane>
  );
}
