"use client";

import {
  ArrowsLeftRight,
  Baby,
  CaretLeft,
  Check,
  Egg,
  Flask,
  Grains,
  Heart,
  NotePencil,
  Package,
  Scales,
  Skull,
  Syringe,
  Tag,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ComponentType, type RefObject } from "react";

import type { Animal, Ulid } from "@galaxy-farm/core";

import { forgetLogDrafts } from "@/lib/log-draft";
import { useRecords } from "@/lib/local/use-records";

import { BreedingDetails } from "./breeding-details";
import { CalvingDetails } from "./calving-details";
import { DeathDetails } from "./death-details";
import { EggsDetails } from "./eggs-details";
import { FertilityDetails } from "./fertility-details";
import { FeedingDetails } from "./feeding-details";
import {
  addressStart,
  eligible,
  isLogKind,
  LOG_GROUPS,
  logHref,
  needsAnimals,
  partnerOf,
  returnTo,
  singleAnimal,
  TILES,
  type LogKind,
  type LogStart,
  type Step,
} from "./log-kinds";
import { StepBody, type DetailsProps, type SavedSummary } from "./log-parts";
import { MoveDetails } from "./move-details";
import { NotePhotoDetails } from "./note-photo-details";
import { SaleDetails } from "./sale-details";
import { SuppliesDetails } from "./supplies-details";
import { TreatmentDetails } from "./treatment-details";
import { WeightDetails } from "./weight-details";
import { WhoStep } from "./who-step";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * ＋ Log — record something in four full-screen steps: what, who, details,
 * saved (spec §8: every frequent action two taps from its context).
 *
 * Other screens link straight into the middle of it:
 * `/admin/log?kind=treatment&animals=<id>,<id>` opens on the details with
 * those animals chosen, so "Treatment" on a cow's page is one tap from the
 * form, `&flock=<id>` puts the eggs form on that flock, and `&from=<page>` is
 * where Close and Done go back to. See `startFrom` in `log-kinds.ts` for the exact rules.
 *
 * Once open, the address keeps the place too (`&step=2|3`, animals ticked on
 * step 2 included), so Back and a refresh return to the same step. See `addressStart`.
 *
 * Nothing here writes on its own. Each kind's form writes through the same
 * mutation path and schema as the screen that owns that record, so a weight
 * logged here and a weight logged on the weights screen are the same thing.
 *
 * On a phone it covers the whole screen, tab bar included — it is a task, not
 * a place — and on a desk it sits in a centered column.
 */

/** One Phosphor icon per kind. Kept here rather than in log-kinds.ts, which the shell imports. */
const GLYPH: Readonly<Record<LogKind, Icon>> = {
  treatment: Syringe,
  weight: Scales,
  feeding: Grains,
  calving: Baby,
  heat: Heart,
  breeding: Heart,
  move: ArrowsLeftRight,
  photo: NotePencil,
  note: NotePencil,
  eggs: Egg,
  supplies: Package,
  sale: Tag,
  death: Skull,
  fertility: Flask,
};

/**
 * The three kinds used most recently, on this device only (localStorage, never
 * synced). Stored as tile kinds, newest first. A device that refuses storage
 * simply shows no recents.
 */
const RECENT_KEY = "gf.log.recent";
const RECENT_COUNT = 3;

function readRecent(): readonly LogKind[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(parsed)
      ? parsed
          .filter((item): item is LogKind => typeof item === "string" && isLogKind(item))
          .slice(0, RECENT_COUNT)
      : [];
  } catch {
    return [];
  }
}

function writeRecent(kind: LogKind): readonly LogKind[] {
  const next = [kind, ...readRecent().filter((item) => item !== kind)].slice(0, RECENT_COUNT);
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Private browsing or a full store: the Log still works, it just forgets.
  }
  return next;
}

const DETAILS: Readonly<Record<LogKind, ComponentType<DetailsProps>>> = {
  treatment: TreatmentDetails,
  weight: WeightDetails,
  calving: CalvingDetails,
  heat: BreedingDetails,
  breeding: BreedingDetails,
  move: MoveDetails,
  photo: NotePhotoDetails,
  note: NotePhotoDetails,
  eggs: EggsDetails,
  feeding: FeedingDetails,
  supplies: SuppliesDetails,
  sale: SaleDetails,
  death: DeathDetails,
  fertility: FertilityDetails,
};

export function LogFlow({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const params = useSearchParams();
  const { records: animals, loading } = useRecords<Animal>("animals", { propertyId });
  // An address with no step is a new entry, not a refresh partway through one,
  // so nothing typed for an earlier entry may be waiting in its fields. Done
  // while rendering, before any form reads its drafts.
  useState(() => {
    if (typeof window !== "undefined" && params.get("step") === null) forgetLogDrafts();
  });

  const asked = {
    kind: params.get("kind"),
    animals: params.get("animals"),
    step: params.get("step"),
  };
  const home = returnTo(params.get("from"));
  // Only ever a preselection: the eggs form checks it against the live flocks.
  const flock = (params.get("flock") ?? "").trim();
  // Linked animals can only be checked against the herd once it has loaded,
  // so the flow waits for it rather than opening on the wrong step.
  const waiting = loading && (asked.animals ?? "") !== "";
  const flowRef = useRef<HTMLDivElement>(null);
  useInertShell(flowRef);

  return (
    <div
      ref={flowRef}
      className="fixed inset-0 z-40 flex flex-col bg-canvas md:relative md:inset-auto md:z-auto md:mx-auto md:w-full md:max-w-[560px] md:bg-transparent"
    >
      {waiting ? (
        <Shell step={undefined} onBack={undefined} home={home}>
          <StepBody>
            <RecordsWait />
          </StepBody>
        </Shell>
      ) : (
        <Flow
          propertyId={propertyId}
          actorId={actorId}
          animals={animals}
          start={addressStart(asked, animals)}
          home={home}
          {...(flock === "" ? {} : { flockId: flock as Ulid })}
        />
      )}
    </div>
  );
}

/**
 * While the Log is open, the page behind it is inert (audit A24). The top bar,
 * Settings, the tabs and the section strip stay where they are in the layout,
 * but Tab and a screen reader cannot reach them, and "Close" is not painted
 * over "Settings". Every sibling between the Log and the admin surface is
 * marked; the marks are lifted when the Log closes.
 */
function useInertShell(flow: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const marked: Element[] = [];
    let node = flow.current;
    while (
      node !== null &&
      node !== document.body &&
      node.dataset["surface"] !== "admin" &&
      node.parentElement !== null
    ) {
      for (const sibling of Array.from(node.parentElement.children)) {
        // The toast stack is a live region beside the page. Its Undo has to
        // stay tappable while the Log is open, so it is left alone.
        if (
          sibling !== node &&
          !sibling.hasAttribute("inert") &&
          !sibling.hasAttribute("aria-live")
        ) {
          sibling.setAttribute("inert", "");
          marked.push(sibling);
        }
      }
      node = node.parentElement;
    }
    return () => {
      for (const element of marked) element.removeAttribute("inert");
    };
  }, [flow]);
}

function Flow({
  propertyId,
  actorId,
  animals,
  start,
  home,
  flockId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly animals: readonly Animal[];
  readonly start: LogStart;
  /** The page the Log was opened from, which Close and Done return to. */
  readonly home: string;
  /** The flock a flock's page opened the Log for, if any. */
  readonly flockId?: Ulid | undefined;
}) {
  // The address is the one source of truth: the step, the kind and the picks
  // are read from it on every render, so Back and a refresh keep the place.
  const { kind, animalIds: selected } = start;
  const [initialIds] = useState(start.animalIds);
  const [saved, setSaved] = useState<SavedSummary | undefined>();
  const step: Step = saved === undefined ? start.step : 4;
  // Read after mount: the server has no device history, so reading during
  // render would draw a different first screen from the one the server sent.
  const [recent, setRecent] = useState<readonly LogKind[]>([]);
  // Steps this flow pushed that Back can still undo with history.back().
  const pushed = useRef(0);
  // Set while a save steps back over the entry's own steps: the address to leave there.
  const collapsing = useRef<string | undefined>(undefined);
  useEffect(() => {
    setRecent(readRecent());
  }, []);
  useEffect(() => {
    // Back at "Log what?" is starting over, so nothing typed waits in a form.
    if (step === 1) forgetLogDrafts();
  }, [step]);
  useEffect(() => {
    // A link from a cow's page opens on step 2 or 3 with no step in the
    // address, which is how a new entry is told from a refresh. Writing the
    // step in keeps what is typed here through a refresh.
    if (start.step !== 1 && new URLSearchParams(window.location.search).get("step") === null) {
      window.history.replaceState(null, "", addressWith({ step: String(start.step) }));
    }
  }, [start.step]);
  useEffect(() => {
    function moved() {
      if (collapsing.current !== undefined) {
        // The save's own step back. Saved stays up, on the entry it began at.
        window.history.replaceState(null, "", collapsing.current);
        collapsing.current = undefined;
        return;
      }
      // Back or Forward moved the address, so whatever Saved showed is over.
      pushed.current = Math.max(0, pushed.current - 1);
      setSaved(undefined);
    }
    window.addEventListener("popstate", moved);
    return () => window.removeEventListener("popstate", moved);
  }, []);

  const byId = useMemo(() => new Map(animals.map((animal) => [animal.id, animal])), [animals]);
  const chosen = selected
    .map((id) => byId.get(id))
    .filter((animal): animal is Animal => animal !== undefined);

  function go(changes: AddressChanges) {
    window.history.pushState(null, "", addressWith(changes));
    pushed.current += 1;
  }

  function pick(next: LogKind) {
    setRecent(writeRecent(next));
    // Keep whoever is already chosen and can take this kind — someone who
    // came from a cow's page and changed their mind about what to log still
    // means her.
    const keep = selected.filter((id) => {
      const animal = byId.get(id);
      return animal !== undefined && eligible(next, animal);
    });
    const kept = singleAnimal(next) ? keep.slice(0, 1) : keep;
    go({
      kind: next,
      step: String(needsAnimals(next) ? 2 : 3),
      animals: kept.join(","),
      ...UNSAID,
    });
  }

  function back() {
    if (pushed.current > 0) {
      window.history.back();
      return;
    }
    // Opened straight into step 2 or 3, so there is no earlier entry to go to.
    const toWho = step === 3 && kind !== undefined && needsAnimals(kind);
    window.history.replaceState(
      null,
      "",
      addressWith(toWho ? { step: "2" } : { step: "1", kind: undefined, ...UNSAID }),
    );
  }

  function finish(summary: SavedSummary) {
    forgetLogDrafts();
    setSaved(summary);
    // The address forgets the entry, so a refresh does not reopen an empty form.
    const forgotten = logHref({ from: home });
    if (pushed.current === 0) {
      window.history.replaceState(null, "", forgotten);
      return;
    }
    // The entry's own steps leave the history too, so Back from Saved leaves
    // the Log and does not reopen a step of what was just saved.
    collapsing.current = forgotten;
    const steps = pushed.current;
    pushed.current = 0;
    window.history.go(-steps);
  }

  function again() {
    setSaved(undefined);
    window.history.replaceState(
      null,
      "",
      addressWith({ step: "1", kind: undefined, animals: initialIds.join(","), ...UNSAID }),
    );
  }

  const Details = kind === undefined ? undefined : DETAILS[kind];

  return (
    <Shell step={step} onBack={step === 2 || step === 3 ? back : undefined} home={home}>
      {step === 1 ? (
        <StepBody>
          <h1 className="text-ink">Log what?</h1>
          {recent.length === 0 ? null : (
            <section aria-labelledby="log-recent" className="flex flex-col gap-2.5">
              <h2 id="log-recent" className="gf-label">
                Recent
              </h2>
              <ul className="grid grid-cols-3 gap-2">
                {recent.map((kind) => {
                  const tile = TILES.find((item) => item.kind === kind);
                  return tile === undefined ? null : (
                    <li key={kind} className="flex">
                      <LogTile tile={tile} compact onPick={pick} />
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {LOG_GROUPS.map((group) => (
            <section
              key={group}
              aria-labelledby={`log-group-${group}`}
              className="flex flex-col gap-2.5"
            >
              <h2 id={`log-group-${group}`} className="gf-label">
                {group}
              </h2>
              <ul className="grid grid-cols-2 gap-2.5">
                {TILES.filter((tile) => tile.group === group).map((tile) => (
                  <li key={tile.kind} className="flex">
                    <LogTile tile={tile} onPick={pick} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </StepBody>
      ) : null}

      {step === 2 && kind !== undefined ? (
        <WhoStep
          propertyId={propertyId}
          kind={kind}
          animals={animals}
          selected={selected}
          // Ticking rewrites this entry's address, so a refresh keeps the picks.
          // The step is written too: with none, an address holding animals reads as step 3.
          onSelected={(ids) =>
            window.history.replaceState(
              null,
              "",
              addressWith({ step: "2", animals: ids.join(",") }),
            )
          }
          onNext={() => go({ step: "3" })}
        />
      ) : null}

      {step === 3 && Details !== undefined && kind !== undefined ? (
        <Details
          // A fresh form for each kind, so heat's fields never leak into a breeding.
          key={kind}
          propertyId={propertyId}
          actorId={actorId}
          kind={kind}
          onKind={(next) => {
            if (next === partnerOf(kind)) {
              window.history.replaceState(null, "", addressWith({ step: "3", kind: next }));
            }
          }}
          animals={chosen}
          flockId={flockId}
          onSaved={finish}
        />
      ) : null}

      {step === 4 && saved !== undefined ? (
        <Saved summary={saved} onAgain={again} home={home} />
      ) : null}
    </Shell>
  );
}

type AddressChanges = Partial<
  Record<"step" | "kind" | "animals" | "count" | "to", string | undefined>
>;

/**
 * An egg count and a move's place belong to the entry they arrived with.
 * Back at "Log what?", or on a kind picked there, they are dropped, so the
 * next Eggs or Move does not open filled in with something nobody said.
 */
const UNSAID = { count: undefined, to: undefined } as const;

/**
 * This page's address with some of the Log's parameters changed. Anything else
 * in the address, such as `from` and `flock`, is kept as it is.
 */
function addressWith(changes: AddressChanges): string {
  const query = new URLSearchParams(window.location.search);
  for (const [key, value] of Object.entries(changes)) {
    // crud-guard: allow-unconfirmed — drops a parameter from an address; nothing is stored
    if (value === undefined || value === "") query.delete(key);
    else query.set(key, value);
  }
  // Commas stay readable in `animals=a,b`; they are the same in a query either way.
  const text = query.toString().replace(/%2C/g, ",");
  return `${window.location.pathname}${text === "" ? "" : `?${text}`}`;
}

/** One kind on step 1: its icon, its name and what it is for. */
function LogTile({
  tile,
  compact = false,
  onPick,
}: {
  readonly tile: (typeof TILES)[number];
  readonly compact?: boolean;
  readonly onPick: (kind: LogKind) => void;
}) {
  const Glyph = GLYPH[tile.kind];
  return (
    <button
      type="button"
      onClick={() => onPick(tile.kind)}
      className={`flex w-full items-start gap-3 rounded-density border border-rule bg-panel text-left font-semibold text-ink hover:border-edge focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action ${
        compact ? "min-h-[84px] flex-col p-2.5" : "min-h-[92px] p-3.5"
      }`}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-density bg-raised text-action">
        <Glyph aria-hidden size={22} weight="regular" />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className={compact ? "text-sm leading-snug" : ""}>{tile.label}</span>
        {compact ? null : <span className="text-xs font-normal text-muted">{tile.hint}</span>}
      </span>
    </button>
  );
}

/** The bar across the top — Back, which step, Close — and the step below it. */
function Shell({
  step,
  onBack,
  home,
  children,
}: {
  readonly step: Step | undefined;
  readonly onBack: (() => void) | undefined;
  readonly home: string;
  readonly children: React.ReactNode;
}) {
  return (
    <>
      <header className="flex items-center justify-between px-2.5 pb-2 pt-[calc(0.5rem+var(--safe-top))] md:px-0">
        {onBack === undefined ? (
          <span className="w-11" />
        ) : (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-target items-center px-1.5 font-medium text-action focus-visible:outline-2 focus-visible:outline-action"
          >
            <CaretLeft aria-hidden size={18} weight="bold" className="mr-0.5" />
            Back
          </button>
        )}
        <span className="text-sm font-medium text-muted">
          {step === undefined || step === 4 ? "" : `Step ${step} of 3`}
        </span>
        <Link
          href={home}
          onClick={forgetLogDrafts}
          className="inline-flex min-h-target items-center px-1.5 font-medium text-action focus-visible:outline-2 focus-visible:outline-action"
        >
          Close
        </Link>
      </header>
      {children}
    </>
  );
}

function Saved({
  summary,
  onAgain,
  home,
}: {
  readonly summary: SavedSummary;
  readonly onAgain: () => void;
  readonly home: string;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3.5 overflow-y-auto px-6 py-10 text-center">
      <span className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-calm/15 text-calm">
        <Check aria-hidden size={34} weight="bold" />
      </span>
      {/* Announced, so a screen reader hears the save land. */}
      <div role="status" className="flex flex-col gap-2">
        <h1 className="text-ink">{summary.headline}</h1>
        {summary.detail === undefined || summary.detail === "" ? null : (
          <p className="text-muted">{summary.detail}</p>
        )}
      </div>
      {summary.followUp}
      <div className="mt-3 flex w-full flex-col gap-2.5">
        <button
          type="button"
          onClick={onAgain}
          className="inline-flex min-h-14 w-full items-center justify-center rounded-density bg-action text-base font-semibold text-action-ink hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
        >
          Log something else
        </button>
        <Link
          href={home}
          className="inline-flex min-h-[52px] w-full items-center justify-center rounded-density border border-edge bg-panel text-base font-semibold text-ink hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
        >
          Done
        </Link>
      </div>
    </div>
  );
}
