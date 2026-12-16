"use client";
import { CaretLeft } from "@phosphor-icons/react/dist/ssr";

import {
  ArrowsLeftRight,
  Baby,
  Basket,
  BowlFood,
  Bug,
  Camera,
  CaretRight,
  Dna,
  DotsThree,
  Drop,
  Fire,
  FirstAidKit,
  Flask,
  GasPump,
  Gauge,
  ListChecks,
  WarningOctagon,
  Microscope,
  NotePencil,
  PencilSimple,
  Plant,
  Skull,
  Pill as PillIcon,
  Scales,
  Scissors,
  Shovel,
  SprayBottle,
  Stethoscope,
  Syringe,
  Wrench,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import type { ChangeEvent, ReactNode } from "react";

import type { Animal, Ulid, Zone } from "@galaxy-farm/core";
import {
  ACTION_TILE_CLASS,
  buttonClass,
  Pill,
  Section,
  type Tone,
  useToast,
} from "@galaxy-farm/ui";

import { ChipRow, Row, Rows } from "@/app/(admin)/admin/cattle/[id]/_components/record-rows";
import { PlaceBento } from "@/app/_components/place-bento";
import { storyDay, type AnimalNews, type Pronoun } from "@/lib/animal-story";
import { placeHref } from "@/lib/places";
import { useHashTab } from "@/lib/use-hash-state";
import { placeBento } from "@/lib/place-bento";
import { useAttachPhotos } from "@/lib/photos/use-photos";
import { useShareSummary } from "@/app/(admin)/_components/share-button";

/**
 * The parts every animal's own page is built from (V2 Animal).
 *
 * The cow's page set the anatomy — who she is, big buttons for what people do
 * to her, "Coming up", one History newest first, and everything else behind
 * one disclosure. A dog's page and a horse's page are that same page with
 * different buttons and different records, so the shapes live here once and a
 * shot on the cat reads exactly like a shot on the cow.
 *
 * Nothing in this file reads or writes a record of its own. Each page decides
 * what its buttons open and which records become rows; these only draw them.
 */

// ── Action tiles ──────────────────────────────────────────────────────────

/**
 * The grid of big buttons under an animal's name: four across, or three
 * across where the page shows six (look K5).
 */
export function ActionGrid({
  label,
  columns = 4,
  id,
  children,
}: {
  readonly label: string;
  readonly columns?: 3 | 4;
  readonly id?: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <nav
      id={id}
      aria-label={label}
      className={`grid gap-2 ${columns === 3 ? "grid-cols-3" : "grid-cols-4"}`}
    >
      {children}
    </nav>
  );
}

/** The likely one: the same tile, filled in. */
export const LEAD_TILE_CLASS =
  "flex min-h-[4.5rem] flex-col items-center justify-center gap-1.5 rounded-density " +
  "border border-action bg-action px-1 text-center text-sm font-semibold text-action-ink hover:opacity-90 " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

/** A tile that goes somewhere — usually the ＋ Log flow, part-way in. */
export function ActionLink({
  href,
  icon,
  lead = false,
  children,
}: {
  readonly href: string;
  readonly icon: ActionIconName;
  /** The one most likely wanted: drawn filled in. One to a page. */
  readonly lead?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <Link
      href={href}
      data-lead={lead ? "" : undefined}
      className={lead ? LEAD_TILE_CLASS : ACTION_TILE_CLASS}
    >
      <ActionIcon name={icon} lead={lead} />
      {children}
    </Link>
  );
}

/** The last tile of six: opens the rest of what can be logged, under the grid. */
export function ActionMore({
  open,
  controls,
  onToggle,
}: {
  readonly open: boolean;
  /** The id of the grid it opens. */
  readonly controls: string;
  readonly onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      // Named only while it is open: closed, the grid is not on the page to point at.
      aria-controls={open ? controls : undefined}
      onClick={onToggle}
      className={ACTION_TILE_CLASS}
    >
      <DotsThree aria-hidden size={24} weight="bold" className="text-action" />
      More
    </button>
  );
}

/** A tile that opens a form on this page, in a side panel (a sheet on a phone). */
export function ActionButton({
  onClick,
  icon,
  lead = false,
  children,
}: {
  readonly onClick: () => void;
  readonly icon: ActionIconName;
  /** The one most likely wanted: drawn filled in. One to a page. */
  readonly lead?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      data-lead={lead ? "" : undefined}
      className={lead ? LEAD_TILE_CLASS : ACTION_TILE_CLASS}
    >
      <ActionIcon name={icon} lead={lead} />
      {children}
    </button>
  );
}

/**
 * "What happened?" as six buttons (look K5): up to five tiles, the likeliest
 * first and filled in, and More, which opens the rest under the grid so
 * nothing is lost by the choice.
 */
export function WhatHappened({
  subject,
  children,
  more,
}: {
  /** What the buttons log for, as the grid is announced: "animal", "horse", "pet". */
  readonly subject: string;
  /** The leading tiles, the likely one first. */
  readonly children: ReactNode;
  /** Every other tile, shown under the grid once More is pressed. */
  readonly more?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const headingId = useId();
  const restId = useId();
  const hasMore = more !== undefined && more !== null;
  return (
    <section aria-labelledby={headingId} data-animal-actions className="flex flex-col gap-2">
      <h2 id={headingId} className="text-ink">
        What happened?
      </h2>
      <ActionGrid label={`Log for this ${subject}`} columns={3}>
        {children}
        {hasMore ? (
          <ActionMore open={open} controls={restId} onToggle={() => setOpen((was) => !was)} />
        ) : null}
      </ActionGrid>
      {open && hasMore ? (
        <ActionGrid id={restId} label={`More things to log for this ${subject}`} columns={3}>
          {more}
        </ActionGrid>
      ) : null}
    </section>
  );
}

/**
 * The camera, straight away (issue #9: a photo is ≤2 taps from the profile).
 *
 * Through the same photo pipeline the gallery uses, so the picture queues on
 * the device and works with no signal.
 */
export function PhotoAction({
  animalId,
  propertyId,
  actorId,
}: {
  readonly animalId: Ulid;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const intake = useAttachPhotos({ propertyId, actorId, ownerEntity: "Animal", ownerId: animalId });
  const id = useId();
  const { show } = useToast();

  // A photo that could not be added says so out loud: a tile that quietly
  // went back to "Photo" reads as a photo taken.
  const { problem, clearProblem } = intake;
  useEffect(() => {
    if (problem === undefined) return;
    show({ message: problem, tone: "danger" });
    // crud-guard: allow-unconfirmed — clears an error message; nothing persisted is touched
    clearProblem();
  }, [problem, clearProblem, show]);

  function pick(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    // Cleared first, so retaking a photo the phone names `image.jpg` both
    // times still fires a change.
    event.target.value = "";
    if (files.length > 0) void intake.attach(files);
  }

  return (
    <label
      htmlFor={id}
      className={`${ACTION_TILE_CLASS} relative cursor-pointer ${intake.busy ? "opacity-60" : ""}`}
    >
      <input
        id={id}
        type="file"
        accept="image/*"
        // No `capture`: it forces the camera, and a phone then never offers
        // its photo library — a picture already taken could not be added.
        // Without it the phone asks "Take Photo or Choose from Library".
        multiple
        aria-label="Photo"
        aria-busy={intake.busy}
        disabled={intake.busy}
        onChange={pick}
        className="sr-only"
      />
      <ActionIcon name="photo" />
      {intake.busy ? "Adding…" : "Photo"}
    </label>
  );
}

export type ActionIconName =
  | "treatment"
  | "weight"
  | "calving"
  | "heat"
  | "breeding"
  | "move"
  | "photo"
  | "note"
  | "death"
  | "fertility"
  | "shot"
  | "medicine"
  | "worming"
  | "vet"
  | "food"
  | "edit"
  | "meter"
  | "service"
  | "fuel"
  | "water"
  | "plant"
  | "pick"
  | "weed"
  | "feed"
  | "spray"
  | "soil"
  | "breakdown"
  | "check";

const ICONS: Readonly<Record<ActionIconName, Icon>> = {
  treatment: FirstAidKit,
  weight: Scales,
  calving: Baby,
  heat: Fire,
  breeding: Dna,
  move: ArrowsLeftRight,
  photo: Camera,
  note: NotePencil,
  death: Skull,
  fertility: Microscope,
  // The syringe: a vaccination is a shot whichever animal takes it.
  shot: Syringe,
  medicine: PillIcon,
  worming: Bug,
  vet: Stethoscope,
  food: BowlFood,
  edit: PencilSimple,
  meter: Gauge,
  service: Wrench,
  fuel: GasPump,
  // A garden bed's: what is done to the ground and what comes out of it.
  water: Drop,
  plant: Plant,
  pick: Basket,
  weed: Scissors,
  feed: Flask,
  spray: SprayBottle,
  soil: Shovel,
  // A machine's: it stopped, and the look round before it runs.
  breakdown: WarningOctagon,
  check: ListChecks,
};

/** Phosphor icons, one weight, in the action color. */
export function ActionIcon({
  name,
  lead = false,
}: {
  readonly name: ActionIconName;
  /** On a filled tile the icon takes the tile's own ink. */
  readonly lead?: boolean;
}) {
  const Glyph = ICONS[name];
  return <Glyph aria-hidden size={24} weight="duotone" className={lead ? "" : "text-action"} />;
}

// ── Coming up and History ─────────────────────────────────────────────────

/** One thing that happened, or will: the row both lists are made of. */
export interface TimelineRow {
  readonly key: string;
  readonly date: Date;
  readonly title: string;
  /** The title drawn with more than text, such as a count's sign in color. */
  readonly titleNode?: ReactNode;
  readonly line: string;
  /** Somebody's own words about it. Wraps and is never cut short. */
  readonly notes?: string | undefined;
  readonly chip?: { readonly tone: Tone; readonly label: string } | undefined;
  /** Opens the record behind the row — its editor — when the page has one. */
  readonly onSelect?: (() => void) | undefined;
  /** What pressing the row does, for a screen reader. */
  readonly selectLabel?: string | undefined;
}

function TimelineItem({ row }: { readonly row: TimelineRow }) {
  return (
    <Row
      title={row.title}
      line={row.line}
      chip={row.chip === undefined ? undefined : <Pill tone={row.chip.tone}>{row.chip.label}</Pill>}
      onSelect={row.onSelect}
      selectLabel={row.selectLabel}
    />
  );
}

/** "Coming up": the next few things to be ready for, soonest first. */
export function ComingUpSection({ rows }: { readonly rows: readonly TimelineRow[] }) {
  return (
    <Section title="Coming up">
      {rows.length === 0 ? (
        <p className="text-sm text-muted">Nothing coming up.</p>
      ) : (
        <Rows label="Coming up">
          {rows.map((row) => (
            <TimelineItem key={row.key} row={row} />
          ))}
        </Rows>
      )}
    </Section>
  );
}

/** How much History shows before "Show all" — about a phone screen. */
export const HISTORY_PAGE = 12;

/** One entry on the line: a dot, what happened, and when. */
function LineItem({ row }: { readonly row: TimelineRow }) {
  const body = (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-semibold [overflow-wrap:anywhere]">{row.titleNode ?? row.title}</span>
        {row.line === "" ? null : <span className="text-sm text-muted">{row.line}</span>}
        {row.notes === undefined || row.notes === "" ? null : (
          <span className="whitespace-pre-line text-sm text-ink [overflow-wrap:anywhere]">
            {row.notes}
          </span>
        )}
      </span>
      {row.chip === undefined ? null : (
        <span className="shrink-0">
          <Pill tone={row.chip.tone}>{row.chip.label}</Pill>
        </span>
      )}
    </>
  );
  const shape =
    "flex min-h-[3rem] min-w-0 flex-1 items-center gap-3 py-1.5 pr-2 text-left text-ink";
  return (
    <li className="relative flex items-center pl-5">
      <span
        aria-hidden
        className="absolute -left-[7px] top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border-2 border-action bg-canvas"
      />
      {row.onSelect === undefined ? (
        <div className={shape}>{body}</div>
      ) : (
        <button
          type="button"
          onClick={row.onSelect}
          aria-haspopup="dialog"
          {...(row.selectLabel === undefined ? {} : { "aria-label": row.selectLabel })}
          className={`${shape} rounded-density hover:bg-raised focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action`}
        >
          {body}
        </button>
      )}
    </li>
  );
}

/**
 * One History, newest first, every kind of record in it, drawn as a line to
 * scroll back along (look K5).
 */
export function HistorySection({
  rows,
  name,
}: {
  readonly rows: readonly TimelineRow[];
  /** The animal's name, so the list announces whose history it is. */
  readonly name: string;
}) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? rows : rows.slice(0, HISTORY_PAGE);

  return (
    <Section title="History" description={rows.length === 0 ? undefined : `${rows.length} on file`}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">Nothing recorded yet.</p>
      ) : (
        <div className="flex flex-col gap-2">
          <ol
            role="list"
            aria-label={`History for ${name}`}
            data-history-line
            className="m-0 ml-1.5 flex list-none flex-col border-l-2 border-rule p-0"
          >
            {shown.map((row) => (
              <LineItem key={row.key} row={row} />
            ))}
          </ol>
          {rows.length > HISTORY_PAGE ? (
            <button
              type="button"
              onClick={() => setShowAll((was) => !was)}
              className="inline-flex min-h-target items-center self-start text-sm font-semibold text-action underline-offset-2 hover:underline"
            >
              {showAll ? "Show fewer" : `Show all ${rows.length}`}
            </button>
          ) : null}
        </div>
      )}
    </Section>
  );
}

/**
 * The dated lines the Log's Note writes, as History rows.
 *
 * A note is added to the top of the animal's `notes` as `YYYY-MM-DD: text`
 * (see the Log's note form), so the field is itself a dated log. Undated text —
 * whatever somebody typed into the editor — is left for the details, where it
 * reads as a description rather than an event.
 */
export function noteRows(animal: Pick<Animal, "notes">): TimelineRow[] {
  const rows: TimelineRow[] = [];
  for (const [index, raw] of (animal.notes ?? "").split("\n").entries()) {
    const match = /^(\d{4})-(\d{2})-(\d{2}): (.+)$/.exec(raw.trim());
    if (match === null) continue;
    const [, year, month, day, text] = match;
    // Noon, like every other date the Log writes, so no time zone moves it a day.
    const date = new Date(Number(year), Number(month) - 1, Number(day), 12);
    rows.push({
      key: `note:${index}`,
      date,
      title: text ?? "",
      line: `Note · ${date.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" })}`,
    });
  }
  return rows;
}

/** A death as a line of History: the day, and the cause when one was given. */
export function deathRows(
  animal: Pick<Animal, "diedOn" | "causeOfDeath">,
  onSelect?: () => void,
): TimelineRow[] {
  if (animal.diedOn === undefined) return [];
  const day = animal.diedOn.toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return [
    {
      key: "death",
      date: animal.diedOn,
      title: "Died",
      line: animal.causeOfDeath === undefined ? day : `${day} · ${animal.causeOfDeath}`,
      ...(onSelect === undefined
        ? {}
        : { onSelect, selectLabel: "Died: edit the date or put back" }),
    },
  ];
}

/** The notes somebody typed by hand, without the Log's dated lines (those are History). */
export function undatedNotes(animal: Pick<Animal, "notes">): string | undefined {
  const text = (animal.notes ?? "")
    .split("\n")
    .filter((raw) => !/^\d{4}-\d{2}-\d{2}: /.test(raw.trim()))
    .join("\n")
    .trim();
  return text === "" ? undefined : text;
}

// ── The disclosure ────────────────────────────────────────────────────────

/**
 * Everything a working week does not reach for, behind one button.
 *
 * Closed by default, and the label says what is inside, so nobody has to open
 * it to find out whether the thing they want is there.
 */
export function MoreDisclosure({
  label,
  children,
  openWhen = false,
}: {
  readonly label: string;
  readonly children: ReactNode;
  /** Opens it when true, e.g. when the URL names a view inside. */
  readonly openWhen?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  useEffect(() => {
    if (openWhen) setOpen(true);
  }, [openWhen]);

  return (
    <div className="flex flex-col gap-density">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((was) => !was)}
        className="flex min-h-target w-full items-center justify-between gap-3 rounded-density border border-rule bg-panel px-4 py-3 text-left font-semibold text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
      >
        {label}
        <CaretRight
          aria-hidden
          size={18}
          weight="bold"
          className={`shrink-0 text-muted transition-transform ${open ? "rotate-90" : ""}`}
        />
      </button>
      {open ? (
        <div id={panelId} className="flex flex-col gap-density">
          {children}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Edit, at the end of the name row. On a phone it is the pencil alone, so a
 * long name keeps the row; the button is still named Edit.
 */
export function HeroEdit({
  onClick,
  href,
}: {
  /** Opens the edit panel on this page. */
  readonly onClick?: () => void;
  /** Where the editor is, when it lives on another screen (a garden bed's). */
  readonly href?: string;
}) {
  const className = buttonClass("secondary", { className: "min-w-[2.75rem] px-0 sm:px-4" });
  const face = (
    <>
      <PencilSimple aria-hidden size={20} weight="bold" />
      <span className="sr-only sm:not-sr-only">Edit</span>
    </>
  );
  return href !== undefined ? (
    <Link href={href} className={className}>
      {face}
    </Link>
  ) : (
    <button type="button" aria-haspopup="dialog" onClick={onClick} className={className}>
      {face}
    </button>
  );
}

// ── Her details, one tap away ─────────────────────────────────────────────

/** No view open: the row of chips and nothing under it. */
const CLOSED = "closed";

/**
 * Her details one tap from the top (look K5, CATTLE-R32): a row of outlined
 * chips, nothing open until one is tapped, and tapping the open one closes it.
 * The open view is in the address (`#pedigree`), so a link to one opens it.
 */
export function DetailChips<Id extends string>({
  label,
  views,
  children,
}: {
  /** What the row is, for a screen reader: "Her details". */
  readonly label: string;
  readonly views: readonly { readonly id: Id; readonly label: string }[];
  /** Draws the view that is open. */
  readonly children: (active: Id) => ReactNode;
}) {
  const [view, setView] = useHashTab<Id | typeof CLOSED>(
    undefined,
    [CLOSED, ...views.map((entry) => entry.id)],
    CLOSED,
  );
  return (
    <div data-animal-details className="flex flex-col gap-density">
      <ChipRow label={label}>
        {views.map((entry) => (
          // Outlined, so each reads as a button before any of them is open.
          <button
            key={entry.id}
            type="button"
            aria-pressed={view === entry.id}
            onClick={() => setView(view === entry.id ? CLOSED : entry.id)}
            className={[
              "inline-flex min-h-target shrink-0 items-center whitespace-nowrap rounded-density border px-3.5 text-sm",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action",
              view === entry.id
                ? "border-action bg-action font-semibold text-action-ink"
                : "border-rule bg-panel font-medium text-ink hover:border-action",
            ].join(" ")}
          >
            {entry.label}
          </button>
        ))}
      </ChipRow>
      {view === CLOSED ? null : children(view)}
    </div>
  );
}

// ── Her story and where she is ────────────────────────────────────────────

/** Her story, in the sentences `animalStory` wrote. Nothing when there is nothing to say. */
export function AnimalStory({ sentences }: { readonly sentences: readonly string[] }) {
  if (sentences.length === 0) return null;
  return (
    <p data-animal-story className="m-0 max-w-[65ch] text-density leading-relaxed text-ink">
      {sentences.join(" ")}
    </p>
  );
}

/**
 * Where she is: her place's name, since when, and Move her beside it (look
 * K5), over the farm map simplified into a bento with her place filled in
 * (Eli, 2026-12-16). With no place it says so, and the button is the way to
 * give her one.
 */
export function WhereBlock({
  they,
  zones,
  zone,
  label,
  since,
  now,
  moveHref,
  onMove,
  noneLabel = "No pen or pasture",
  note,
}: {
  readonly they: Pronoun;
  readonly zones: readonly Zone[];
  /** The place she is in: the pasture before the stall. Undefined when she has none. */
  readonly zone: Zone | undefined;
  /** How it reads: one name, or "Pasture 3 and Barn stall 2". */
  readonly label: string;
  readonly since?: Date | undefined;
  readonly now: Date;
  /** The Log's move, already on her. Left off once she has gone. */
  readonly moveHref?: string | undefined;
  /** The move, where the page has its own form for it and the Log has none. */
  readonly onMove?: (() => void) | undefined;
  /** What is said when there is no place: a flock has a coop, not a pen. */
  readonly noneLabel?: string;
  /** One more quiet line: a cow in a stall with no pasture to go out to. */
  readonly note?: string | undefined;
}) {
  const subject = `${they.subject.toLowerCase()} ${they.subject === "They" ? "are" : "is"}`;
  const bento = placeBento(zones, zone?.id);
  return (
    <section
      aria-label={`Where ${subject}`}
      data-animal-where
      className="flex flex-col gap-3 rounded-density border border-rule bg-panel p-3"
    >
      <div className="flex items-center gap-3">
        <p className="m-0 flex min-w-0 flex-1 flex-col">
          {zone === undefined ? (
            <b className="text-ink">{noneLabel}</b>
          ) : (
            <Link
              href={placeHref(zone.id)}
              className="inline-flex min-h-target items-center self-start font-semibold text-ink underline-offset-2 [overflow-wrap:anywhere] hover:underline"
            >
              {label}
            </Link>
          )}
          {zone === undefined || since === undefined ? null : (
            <span className="text-sm text-muted">Since {storyDay(since, now)}</span>
          )}
          {note === undefined ? null : <span className="text-sm text-muted">{note}</span>}
        </p>
        {moveHref === undefined ? null : (
          <Link href={moveHref} className={buttonClass("secondary", { className: "shrink-0" })}>
            Move {they.object}
          </Link>
        )}
        {onMove === undefined ? null : (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={onMove}
            className={buttonClass("secondary", { className: "shrink-0" })}
          >
            Move {they.object}
          </button>
        )}
      </div>
      {bento === undefined ? null : (
        <Link
          href={`/admin/farm#place=${bento.hereId}`}
          aria-label={`Show where ${subject} on the farm map`}
          className="block rounded-density focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
        >
          {/* Four to a row on a phone, where six leaves no room for a name. */}
          <PlaceBento rows={bento.narrowRows} className="sm:hidden" />
          <PlaceBento rows={bento.rows} className="max-sm:hidden" />
        </Link>
      )}
    </section>
  );
}

// ── The header ────────────────────────────────────────────────────────────

/**
 * Who this is, in one navy block (look K5): her tag or the round badge, the
 * name, at most one chip, and the one piece of news that leads the page. The
 * block wears the band's colors, so whatever is drawn in it reads on navy
 * without knowing it is there.
 */
export function AnimalHeader({
  back,
  badge,
  mark,
  title,
  chip,
  facts,
  news,
  share,
  action,
  children,
}: {
  /**
   * A trail drawn above the name. Optional and left off the pet and horse
   * pages: the admin layout draws one Back link above every page, labeled
   * with the previous page's h1, so the name must stay the page's h1.
   */
  readonly back?: { readonly href: string; readonly label: string } | undefined;
  /** What sits in the round badge: the tag, or a stand-in where there is none. */
  readonly badge: string | undefined;
  /**
   * Drawn in place of the round badge: a cow's own ear tag, in its color.
   * `null` draws nothing, for what has no tag or count to show (a machine).
   */
  readonly mark?: ReactNode;
  readonly title: string;
  readonly chip?: ReactNode;
  readonly facts: string;
  /** The one thing to know first: a calving due, a withdrawal, that she has left. */
  readonly news?: AnimalNews | undefined;
  /** What is shared in place of the facts line, when the page says her in sentences. */
  readonly share?: readonly string[] | undefined;
  /** One control at the end of the name row, such as Edit. */
  readonly action?: ReactNode;
  /** Anything that must be said before anybody opens the gate. */
  readonly children?: ReactNode;
}) {
  // Shared as it reads: the name, the tag, and the line of facts under them.
  useShareSummary({
    title: badge === undefined || badge === "" || badge === title ? title : `${title} · ${badge}`,
    lines: share ?? [facts],
  });
  return (
    <header
      data-theme="flying-iron"
      data-animal-hero
      className="flex flex-col gap-2 rounded-density bg-panel p-4 text-ink"
    >
      {back === undefined ? null : (
        <p className="text-xs font-medium text-muted">
          <Link
            href={back.href}
            className="inline-flex min-h-target items-center hover:text-ink md:min-h-0"
          >
            <CaretLeft aria-hidden size={16} weight="bold" className="shrink-0" />
            &nbsp;{back.label}
          </Link>
        </p>
      )}
      <div className="flex min-w-0 items-center gap-3">
        {mark !== undefined ? (
          mark
        ) : (
          <span
            aria-hidden={badge === undefined || badge === "" ? true : undefined}
            className="gf-numeric flex h-14 min-w-[3.5rem] max-w-[7rem] shrink-0 items-center justify-center rounded-full bg-raised px-2 font-semibold text-action"
          >
            <span className="truncate">{badge === undefined || badge === "" ? "–" : badge}</span>
          </span>
        )}
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="min-w-0 text-[1.6em] leading-tight text-ink [overflow-wrap:anywhere] sm:text-[2em]">
              {title}
            </h1>
            {chip ?? null}
          </div>
          {facts === "" ? null : (
            <p data-share-detail className="text-sm text-muted">
              {facts}
            </p>
          )}
        </div>
        {action === undefined ? null : <div className="ml-auto shrink-0">{action}</div>}
      </div>
      {news === undefined ? null : (
        <p
          data-animal-news
          className="m-0 flex flex-wrap items-baseline gap-x-2 text-lg leading-snug"
        >
          <b className={news.tone === "danger" ? "text-danger" : ""}>{news.text}</b>
          {news.detail === undefined || news.detail === "" ? null : (
            <span className="text-base text-muted">{news.detail}</span>
          )}
        </p>
      )}
      {children}
    </header>
  );
}
