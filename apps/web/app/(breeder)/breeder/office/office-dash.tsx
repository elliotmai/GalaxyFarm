"use client";

import {
  Binoculars,
  Check,
  Eye,
  Flask,
  Hand,
  MagnifyingGlass,
  Minus,
  NotePencil,
  PencilSimple,
  PushPin,
  Plus,
  Truck,
  Trash,
  Syringe,
  Warning,
} from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import type { ComponentProps, CSSProperties, ReactNode } from "react";

import type { Unit } from "@galaxy-farm/core";
import { BREEDING_DAYS, STEP_DAYS, groupDay, tankName } from "@galaxy-farm/module-cattle";
import {
  Button,
  Modal,
  ReadState,
  StatusChip,
  type StatusKind,
  useHashSearch,
} from "@galaxy-farm/ui";

import { batchLabel } from "@/app/(admin)/admin/cattle/group/_components/format";
import { EarTag, RowTag } from "@/app/_components/ear-tag";
import {
  addOfficeNote,
  logHayDelivery,
  logHeat,
  markBred,
  pinOfficeNote,
  planBull,
  tickFeeding,
  undoBred,
  undoHayDelivery,
  undoHeat,
  wipeOfficeNote,
} from "@/app/(breeder)/breeder/_actions";
import { BullPicker, planBefore } from "@/app/(breeder)/breeder/_components/bull-picker";
import type { BreederCow, BreederView } from "@/lib/breeder-store";
import { amountWords } from "@/lib/feed-lines";
import { AfterMount } from "@/lib/device-clock";
import type { InkStroke } from "@/lib/office-ink";
import type { OfficeNote, OfficeView, TankLine } from "@/lib/office-store";
import { OfficeInk } from "@/app/(breeder)/breeder/office/office-ink";

/**
 * The ZNT office board, drawn to fit one tablet screen (Eli, 2026-12-03:
 * "as much as possible in one view, without scrolling or typing").
 *
 * Three columns, each a panel under an iron band: Breeding (who to breed now,
 * the group's feeding), the whiteboard, and the stock room (groups, tank, who
 * is coming, hay). Everything common is one tap: quick lines go up on the
 * board by tapping them, hay is counted with + and −, cows are picked from a
 * grid of tags. A quick line shows the moment it is tapped and saves behind
 * itself, and what can be taken back (a wiped note, a load of hay) says Undo. Typing is still there when somebody wants it, in a sheet, but
 * nothing on the board needs it. The things that are long lists (every cow,
 * every cane) open as sheets so the board itself stays still.
 */

/** What the chip says, and the line it puts on the board. */
const QUICK_LINES = [
  { short: "Lut", line: "Order Lutalyse" },
  { short: "CIDRs", line: "Order CIDRs" },
  { short: "Straws", line: "Order straws" },
  { short: "Vet", line: "Call the vet" },
  { short: "Hay", line: "Hay needed" },
] as const;

const PHASE_WORDS = {
  before: "Starts soon",
  cidr: "CIDRs in",
  heat_watch: "Watching for heat",
  breeding: "Breeding days",
  after: "Breeding done",
} as const;

const md = (date: Date) => `${date.getMonth() + 1}/${date.getDate()}`;
const clock = (date: Date) =>
  new Date(date).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const dayShort = (date: Date) =>
  new Date(date).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

/** A batch's cows grouped under their owners, in the order first seen. */
function byOwner<T extends { readonly owner: string }>(cows: readonly T[]) {
  const seen = new Map<string, T[]>();
  for (const cow of cows) seen.set(cow.owner, [...(seen.get(cow.owner) ?? []), cow]);
  return [...seen];
}

type Result = {
  readonly ok: boolean;
  readonly error?: string;
  readonly id?: string;
  /** A breeding that took a straw off the tank's count. */
  readonly drew?: boolean;
};

/** How to take the last thing back, and what the board says once it has. */
type Undo = { readonly run: () => Promise<Result>; readonly said: string };

type Said = { readonly text: string; readonly bad?: boolean; readonly undo?: Undo };

type Sheet =
  /** `picked`: the cow whose tile was tapped, so her choices are already up. */
  | { readonly kind: "heat"; readonly picked?: string }
  | { readonly kind: "note" }
  | { readonly kind: "tank"; readonly tank?: string }
  | {
      readonly kind: "bull";
      readonly id: string;
      readonly mode: "breed" | "plan";
      readonly tag: string;
    };

/** A panel under an iron band: the one device the board repeats. */
function Zone({
  title,
  icon,
  meta,
  action,
  children,
}: {
  readonly title: string;
  readonly icon: ReactNode;
  readonly meta?: ReactNode;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="flex min-h-0 min-w-0 flex-col overflow-hidden border border-rule bg-panel"
    >
      <header
        data-theme="flying-iron"
        className="flex min-h-[3.25rem] shrink-0 items-center gap-3 bg-canvas px-3 text-ink"
      >
        <span aria-hidden className="text-action">
          {icon}
        </span>
        <h2 className="min-w-0 flex-1 truncate text-ink">{title}</h2>
        {meta === undefined ? null : (
          <span className="hidden text-base text-muted xl:inline">{meta}</span>
        )}
        {action}
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">{children}</div>
    </section>
  );
}

/** A small caption over a block inside a zone. */
function Sub({ children, tone }: { readonly children: ReactNode; readonly tone?: "danger" }) {
  return (
    <h3
      className={`text-base font-semibold ${tone === "danger" ? "text-danger" : "text-muted"}`}
      suppressHydrationWarning
    >
      {children}
    </h3>
  );
}

const CHIP =
  "inline-flex min-h-11 items-center justify-center gap-1.5 border border-edge bg-panel px-3 text-base font-semibold text-ink hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action disabled:opacity-50";

const FIELD =
  "min-h-target w-full border-2 border-edge bg-panel px-3 text-density text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

/**
 * The kiosk office board. Drawn only after the device has mounted: the date,
 * the clock and the day's batches are read from this device (see `AfterMount`).
 */
export function OfficeDash(props: ComponentProps<typeof OfficeDashBody>) {
  return (
    <AfterMount>
      <OfficeDashBody {...props} />
    </AfterMount>
  );
}

function OfficeDashBody({
  ink,
  group,
  groupUnavailable,
  office,
  officeUnavailable,
  notes,
  notesUnavailable,
  leading,
  trailing,
}: {
  /** What is drawn on the board with a stylus. */
  readonly ink: readonly InkStroke[];
  readonly group: BreederView;
  readonly groupUnavailable: boolean;
  readonly office: OfficeView;
  readonly officeUnavailable: boolean;
  readonly notes: readonly OfficeNote[];
  readonly notesUnavailable: boolean;
  /** The way back to the boards, when this is a barn screen. */
  readonly leading?: ReactNode;
  /** The clock and weather, when this is a barn screen. */
  readonly trailing?: ReactNode;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [said, setSaid] = useState<Said | undefined>();
  const [sheet, setSheet] = useState<Sheet | undefined>();
  const [boardMode, setBoardMode] = useState<"notes" | "draw">("notes");
  const [today, setToday] = useState(() => new Date());
  /** Quick lines tapped but not yet on the board's own list. */
  const [putting, setPutting] = useState<
    readonly { readonly key: number; readonly body: string; readonly saved: boolean }[]
  >([]);

  // A saved line leaves this list when the board's own copy arrives with it.
  useEffect(() => {
    setPutting((current) =>
      current.some((line) => line.saved) ? current.filter((line) => !line.saved) : current,
    );
  }, [notes]);

  /** One tap puts a line up at once; the save goes on behind it and locks nothing. */
  function putUp(body: string) {
    const key = Date.now() + Math.random();
    setPutting((current) => [...current, { key, body, saved: false }]);
    void addOfficeNote({ body })
      .catch((): Result => ({ ok: false, error: "That did not save. Tap it again." }))
      .then((result: Result) => {
        if (result.ok) {
          setPutting((current) =>
            current.map((line) => (line.key === key ? { ...line, saved: true } : line)),
          );
          const id = result.id;
          // A chip brushed by a sleeve: the line comes straight back off.
          if (id !== undefined) {
            setSaid({
              text: "Put up",
              undo: {
                // crud-guard: allow-unconfirmed — the Undo for a line put up a moment ago
                run: () => wipeOfficeNote({ id }),
                said: "Taken back",
              },
            });
          }
          router.refresh();
        } else {
          setPutting((current) => current.filter((line) => line.key !== key));
          setSaid({ text: result.error ?? "That did not save.", bad: true });
        }
      });
  }

  // A tablet left on the wall shows today, not this morning. Not mid-sheet,
  // so a refresh never closes something somebody is in the middle of.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.querySelector("dialog[open]") !== null) return;
      setToday(new Date());
      router.refresh();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [router]);

  // Words that confirm fade; a failure stays until the next tap.
  useEffect(() => {
    if (said === undefined || said.bad === true || said.undo !== undefined) return;
    const timer = window.setTimeout(() => setSaid(undefined), 4000);
    return () => window.clearTimeout(timer);
  }, [said]);

  function run(
    action: () => Promise<Result>,
    done: string,
    options: {
      readonly undo?: (result: Result) => Undo | undefined;
      readonly close?: boolean;
    } = {},
  ) {
    // The sheet this write came from, if any: the only one its answer may close.
    const from = sheet;
    start(async () => {
      const result = await action();
      if (result.ok) {
        const undo = options.undo?.(result);
        setSaid({ text: done, ...(undo === undefined ? {} : { undo }) });
        if (options.close !== false) setSheet((now) => (now === from ? undefined : now));
      } else {
        setSaid({ text: result.error ?? "That did not save.", bad: true });
      }
      router.refresh();
    });
  }

  const { group: current } = group;
  const cowFor = (id: string): BreederCow | undefined =>
    group.cows.find((candidate) => candidate.id === id) ??
    group.visits.flatMap((visit) => visit.cows).find((candidate) => candidate.id === id);
  const sireFor = (id: string) => group.cows.find((candidate) => candidate.id === id)?.sire;

  const batches = useMemo(() => {
    const now = new Date();
    const seen = new Map<string, BreederView["needsBred"][number][]>();
    for (const hot of group.needsBred) {
      const heading = batchLabel(hot.batchAt, hot.late, now);
      seen.set(heading, [...(seen.get(heading) ?? []), hot]);
    }
    return [...seen];
    // `today` ticks once a minute, which is when "Breed now" can change.
  }, [group.needsBred, today]);

  const frame: CSSProperties = {
    // The kiosk is sized for a gloved hand in the barn; this is a tablet on an
    // office wall, so the targets are 48px and the type a size down, which is
    // what lets three columns fit.
    ["--gf-touch-target" as string]: "3rem",
    ["--gf-text-size" as string]: "17px",
  };

  const lowLines = office.tank.filter((line) => line.low);

  return (
    <div
      style={frame}
      className="flex min-h-0 flex-col !gap-2 lg:h-[calc(100dvh-var(--gf-office-offset,6.5rem))] lg:min-h-[34rem]"
    >
      <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 !border-b-0 !pb-0">
        {leading}
        <div className="flex min-w-0 flex-1 items-baseline gap-x-4 gap-y-1">
          <h1 className="!text-[2.1rem] text-ink">ZNT Office</h1>
          <p className="truncate text-xl font-semibold text-muted" suppressHydrationWarning>
            {today.toLocaleDateString("en-US", {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </p>
        </div>
        {current === undefined || groupUnavailable ? null : (
          <p className="flex items-center gap-3 border-2 border-action px-3 py-1 text-ink">
            <span className="font-heading text-2xl font-semibold">{current.name}</span>
            <span className="text-base text-muted">
              {current.phase === "before"
                ? PHASE_WORDS.before
                : `Day ${current.day}, ${PHASE_WORDS[current.phase]}`}
            </span>
          </p>
        )}
        {trailing}
      </header>

      {said === undefined ? null : (
        <p
          role="status"
          className={`flex shrink-0 items-center gap-3 border-2 px-3 py-1 text-base font-semibold ${
            said.bad === true ? "border-danger text-danger" : "border-calm text-calm"
          }`}
        >
          {said.text}
          {said.undo === undefined ? null : (
            <button
              type="button"
              disabled={pending}
              className="min-h-target px-3 underline underline-offset-4"
              onClick={() => {
                const { run: takeBack, said: after } = said.undo!;
                run(takeBack, after, { close: false });
              }}
            >
              Undo
            </button>
          )}
        </p>
      )}

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1fr)]">
        {/* ------------------------------------------------ Breeding */}
        <Zone
          title="Breeding"
          icon={<Syringe size={26} weight="bold" />}
          meta={group.needsBred.length === 0 ? undefined : `${group.needsBred.length} to breed`}
          action={
            current === undefined ? null : (
              <Button
                variant="primary"
                className="!min-h-12"
                onClick={() => setSheet({ kind: "heat" })}
              >
                <Eye aria-hidden size={20} weight="bold" />
                Log a heat
              </Button>
            )
          }
        >
          {groupUnavailable ? (
            <ReadState
              state="failed"
              what="the breeding group"
              isEmpty
              compact
              retry={<Button onClick={() => router.refresh()}>Try again</Button>}
            />
          ) : current === undefined ? (
            <p className="text-density text-muted">No breeding group on right now.</p>
          ) : (
            <>
              {office.groups.length === 0 ? null : <GroupsStrip groups={office.groups} />}
              <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
                {batches.length === 0 ? null : (
                  // Pinned on top: the one thing that needs a tap right now.
                  <section
                    aria-label="Needs bred"
                    className="flex shrink-0 flex-col gap-2 border-2 border-heat bg-heat-tint p-3"
                  >
                    <h3 className="text-lg font-semibold text-ink">
                      Needs bred <span className="tabular-nums">· {group.needsBred.length}</span>
                    </h3>
                    {batches.map(([heading, hots]) => (
                      <div key={heading} className="flex flex-col gap-2">
                        <Sub>{heading}</Sub>
                        {/* Dad's whiteboard: the owner, then the tags under the
                            name. One tap on a tag is "Bred". */}
                        {byOwner(hots).map(([owner, cows]) => (
                          <div
                            key={owner}
                            className="flex flex-col gap-1 border-t-2 border-ink pt-1"
                          >
                            <p className="font-heading text-2xl font-semibold text-ink">{owner}</p>
                            <ul className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2">
                              {cows.map((hot) => (
                                <li key={hot.id}>
                                  <button
                                    type="button"
                                    aria-label={`Bred: ${hot.label}`}
                                    className="flex min-h-[4.5rem] w-full flex-col items-start justify-center border border-edge bg-panel px-3 py-1 text-left hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
                                    onClick={() =>
                                      setSheet({
                                        kind: "bull",
                                        id: hot.id,
                                        mode: "breed",
                                        tag: hot.label,
                                      })
                                    }
                                  >
                                    <span className="font-heading text-3xl font-semibold leading-none tabular-nums text-ink">
                                      {hot.tag}
                                    </span>
                                    <span className="truncate text-base text-muted">
                                      {hot.standing ? "Standing" : "Patch"} {clock(hot.firstSeen)}
                                      {sireFor(hot.id) === undefined ? "" : ` · ${sireFor(hot.id)}`}
                                    </span>
                                  </button>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    ))}
                  </section>
                )}

                {/* The whole group, one big tile a cow: tap her to log a heat. */}
                {group.cows.length === 0 ? (
                  batches.length === 0 ? (
                    <p className="text-density text-muted">
                      Nobody in heat right now, and no cows are in the group yet.
                    </p>
                  ) : null
                ) : (
                  <section aria-label="The group" className="flex flex-col gap-2">
                    <Sub>
                      {batches.length === 0
                        ? "Nobody in heat right now. Tap a cow to log a heat."
                        : "The group"}
                    </Sub>
                    <ul className="flex flex-col gap-2">
                      {group.cows.map((cow) => (
                        <li key={cow.id}>
                          <RosterTile
                            cow={cow}
                            onPick={() => setSheet({ kind: "heat", picked: cow.id })}
                          />
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {group.visits.map((visit) => (
                  <div key={visit.id} className="flex flex-col gap-1.5">
                    <Sub>
                      At {visit.owner}&apos;s, {dayShort(visit.on)}
                    </Sub>
                    <ul className="flex flex-wrap gap-1.5">
                      {visit.cows.map((away) =>
                        away.done ? (
                          <li
                            key={away.id}
                            className="flex items-center gap-2 border border-rule py-1 pl-1 pr-3 text-base text-muted"
                          >
                            <RowTag animal={away.tile} />
                            <span>{away.label} · Bred</span>
                          </li>
                        ) : (
                          <li key={away.id}>
                            <button
                              type="button"
                              className={`${CHIP} py-1 !pl-1`}
                              onClick={() =>
                                setSheet({
                                  kind: "bull",
                                  id: away.id,
                                  mode: "breed",
                                  tag: away.label,
                                })
                              }
                            >
                              <RowTag animal={away.tile} />
                              {away.label}
                              <span className="text-action">Bred</span>
                            </button>
                          </li>
                        ),
                      )}
                    </ul>
                  </div>
                ))}
              </div>

              {group.watch.length === 0 ? null : (
                <p className="flex shrink-0 items-center gap-2 border-t border-rule pt-2 text-base text-muted">
                  <Binoculars aria-hidden size={22} className="shrink-0" />
                  <span className="min-w-0 truncate">
                    Watching <span className="text-ink">{group.watch.join(", ")}</span>
                  </span>
                </p>
              )}

              {group.feedings.length === 0 ? null : (
                <ul className="flex shrink-0 flex-wrap gap-1.5" aria-label="Feeding">
                  {group.feedings.map((feeding) => (
                    <li key={feeding.key}>
                      <button
                        type="button"
                        disabled={pending}
                        aria-pressed={feeding.done}
                        title={feeding.detail}
                        onClick={() =>
                          run(
                            () => tickFeeding({ key: feeding.key, done: !feeding.done }),
                            feeding.done ? "Feeding un-ticked" : "Fed",
                            {
                              close: false,
                              undo: () => ({
                                run: () => tickFeeding({ key: feeding.key, done: feeding.done }),
                                said: "Taken back",
                              }),
                            },
                          )
                        }
                        className={`${CHIP} ${feeding.done ? "!border-calm !text-calm" : "!bg-action/10"}`}
                      >
                        {feeding.done ? (
                          <Check aria-hidden size={18} weight="bold" />
                        ) : (
                          <Plus aria-hidden size={18} weight="bold" />
                        )}
                        {feeding.done ? "Fed" : "Feed"} {feeding.title}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </Zone>

        {/* ------------------------------------------------ Whiteboard */}
        <Zone
          title="Whiteboard"
          icon={<NotePencil size={26} weight="bold" />}
          meta={notes.length === 0 ? undefined : `${notes.length}`}
        >
          {/* Notes or the pen. The drawing stays mounted either way, so what is on
              it is never lost by looking at the notes. */}
          <div className="flex shrink-0 gap-1.5" role="group" aria-label="Whiteboard view">
            {(["notes", "draw"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={boardMode === mode}
                className={`${CHIP} flex-1 ${boardMode === mode ? "!border-action !bg-action/15" : ""}`}
                onClick={() => setBoardMode(mode)}
              >
                {mode === "notes" ? (
                  <NotePencil aria-hidden size={20} weight="bold" />
                ) : (
                  <PencilSimple aria-hidden size={20} weight="bold" />
                )}
                {mode === "notes" ? "Notes" : "Draw"}
              </button>
            ))}
          </div>
          <div className={`${boardMode === "draw" ? "flex" : "hidden"} min-h-0 flex-1 flex-col`}>
            <OfficeInk initial={ink} />
          </div>
          <div
            className={`${boardMode === "notes" ? "flex" : "hidden"} min-h-0 flex-1 flex-col gap-3 overflow-y-auto`}
          >
            {/* Under the heading, not beside it: beside it, the heading read "WHITEBOA…". */}
            <Button className="!min-h-12 shrink-0" onClick={() => setSheet({ kind: "note" })}>
              <NotePencil aria-hidden size={20} weight="bold" />
              Write
            </Button>
            <div className="flex shrink-0 flex-col gap-1.5">
              <Sub>Quick notes</Sub>
              <ul className="flex flex-wrap gap-1.5">
                {QUICK_LINES.map(({ short, line }) => (
                  <li key={line}>
                    <button
                      type="button"
                      className={CHIP}
                      aria-label={`Put up: ${line}`}
                      onClick={() => putUp(line)}
                    >
                      <Plus aria-hidden size={18} weight="bold" />
                      {short}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            {notesUnavailable && putting.length === 0 ? (
              <ReadState
                state="failed"
                what="the board"
                isEmpty
                compact
                retry={<Button onClick={() => router.refresh()}>Try again</Button>}
              />
            ) : notes.length + putting.length === 0 ? (
              <p className="text-density text-muted">Nothing on the board.</p>
            ) : (
              <ul className="flex min-h-0 flex-col gap-1.5 overflow-y-auto">
                {putting.map((line) => (
                  <li
                    key={line.key}
                    className="flex shrink-0 flex-col border border-rule bg-canvas px-4 py-1.5"
                  >
                    <span className="text-lg leading-snug text-ink">{line.body}</span>
                    <span className="text-base text-muted">
                      {line.saved ? "Just now" : "Saving…"}
                    </span>
                  </li>
                ))}
                {notes.map((note) => (
                  <li
                    key={note.id}
                    className="relative flex shrink-0 items-center gap-2 overflow-hidden border border-rule bg-canvas py-1.5 pl-4 pr-1"
                  >
                    {note.pinned ? (
                      <span aria-hidden className="absolute inset-y-0 left-0 w-1.5 bg-action" />
                    ) : null}
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="line-clamp-2 whitespace-pre-line text-lg leading-snug text-ink">
                        {note.body}
                      </span>
                      <span className="text-base text-muted" suppressHydrationWarning>
                        {note.byName === undefined ? "" : `${note.byName}, `}
                        {dayShort(note.createdAt)}
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={pending}
                      aria-pressed={note.pinned}
                      aria-label={note.pinned ? "Unpin" : "Pin to the top"}
                      onClick={() =>
                        run(
                          () => pinOfficeNote({ id: note.id, pinned: !note.pinned }),
                          note.pinned ? "Unpinned" : "Pinned to the top",
                          {
                            close: false,
                            undo: () => ({
                              run: () => pinOfficeNote({ id: note.id, pinned: note.pinned }),
                              said: "Taken back",
                            }),
                          },
                        )
                      }
                      className={`inline-flex min-h-target min-w-target items-center justify-center ${
                        note.pinned ? "text-action" : "text-muted"
                      } hover:bg-raised focus-visible:outline-2 focus-visible:outline-action`}
                    >
                      <PushPin size={24} weight={note.pinned ? "fill" : "regular"} />
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      aria-label="Wipe"
                      onClick={() =>
                        // crud-guard: allow-unconfirmed — a wipe is a tombstone with Undo right after
                        run(() => wipeOfficeNote({ id: note.id }), "Wiped", {
                          undo: () => ({
                            // crud-guard: allow-unconfirmed — writes the note back, destroys nothing
                            run: () => wipeOfficeNote({ id: note.id, undo: true }),
                            said: "Written back",
                          }),
                          close: false,
                        })
                      }
                      className="inline-flex min-h-target min-w-target items-center justify-center text-danger hover:bg-raised focus-visible:outline-2 focus-visible:outline-action"
                    >
                      <Trash size={24} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Zone>

        {/* ------------------------------------------------ Stock room */}
        <Zone title="Stock room" icon={<Flask size={26} weight="bold" />}>
          {officeUnavailable ? (
            <ReadState
              state="failed"
              what="the stock room"
              isEmpty
              compact
              retry={<Button onClick={() => router.refresh()}>Try again</Button>}
            />
          ) : (
            <>
              <div className="flex shrink-0 flex-col gap-1.5">
                {/* The tank's own button, beside its count: beside the heading it cut "STOCK ROOM". */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Sub>
                    Tank · <span className="tabular-nums text-ink">{office.straws}</span> straws
                  </Sub>
                  <Button className="!min-h-12" onClick={() => setSheet({ kind: "tank" })}>
                    <MagnifyingGlass aria-hidden size={20} weight="bold" />
                    Find a bull
                  </Button>
                </div>
                <TankTiles
                  tank={office.tank}
                  onOpen={(name) => setSheet({ kind: "tank", tank: name })}
                />
                {lowLines.length === 0 ? null : (
                  <ul className="flex flex-wrap gap-1.5" aria-label="To order">
                    {lowLines.slice(0, 2).map((line) => (
                      <li
                        key={line.id}
                        className="inline-flex items-center gap-1.5 border-2 border-danger px-2 py-0.5 text-base font-semibold text-danger"
                      >
                        <Warning aria-hidden size={18} weight="fill" />
                        {line.sireName}
                        <span className="tabular-nums">{line.strawsOnHand}</span>
                      </li>
                    ))}
                    {lowLines.length > 2 ? (
                      <li className="px-1 py-1 text-base text-muted">
                        +{lowLines.length - 2} more
                      </li>
                    ) : null}
                  </ul>
                )}
              </div>

              <div className="flex shrink-0 flex-col gap-1.5">
                <Sub>Coming and going</Sub>
                {office.movements.length === 0 ? (
                  <p className="text-base text-muted">Nobody due in the next two weeks.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-rule border border-rule">
                    {office.movements.slice(0, 2).map((move) => (
                      <li
                        key={move.id}
                        className="flex items-center justify-between gap-3 px-3 py-1 text-base"
                      >
                        <span className="flex min-w-0 items-center gap-2 text-ink">
                          <Truck
                            aria-hidden
                            size={20}
                            className={move.kind === "arriving" ? "text-calm" : "text-muted"}
                            style={
                              move.kind === "leaving" ? { transform: "scaleX(-1)" } : undefined
                            }
                          />
                          <span className="truncate">
                            <span className="font-semibold">{move.owner}</span>
                            {move.head > 0 ? ` · ${move.head}` : ""}
                          </span>
                        </span>
                        <span className="shrink-0 tabular-nums text-muted">
                          {dayShort(move.on)}
                        </span>
                      </li>
                    ))}
                    {office.movements.length > 2 ? (
                      <li className="px-3 py-1 text-base text-muted">
                        +{office.movements.length - 2} more
                      </li>
                    ) : null}
                  </ul>
                )}
              </div>

              {office.hay === undefined ? null : (
                <HayStrip
                  hay={office.hay}
                  pending={pending}
                  onPut={(quantity, vendor) =>
                    run(
                      () =>
                        logHayDelivery({
                          feedTypeId: office.hay!.feedTypeId,
                          quantity,
                          ...(vendor === "" ? {} : { vendorContactId: vendor }),
                        }),
                      `${amountWords(quantity, office.hay!.unit as Unit)} put in`,
                      {
                        close: false,
                        // Counted wrong, or tapped by a sleeve: the load comes straight back off.
                        undo: (result) =>
                          result.id === undefined
                            ? undefined
                            : {
                                run: () => undoHayDelivery({ id: result.id! }),
                                said: "Hay taken back off",
                              },
                      },
                    )
                  }
                />
              )}
            </>
          )}
        </Zone>
      </div>

      {/* ------------------------------------------------ Sheets */}
      {sheet?.kind === "note" ? (
        <NoteSheet
          pending={pending}
          onClose={() => setSheet(undefined)}
          onPut={(body) => run(() => addOfficeNote({ body }), "Put up")}
        />
      ) : null}

      {sheet?.kind === "tank" ? (
        <TankSheet tank={office.tank} first={sheet.tank} onClose={() => setSheet(undefined)} />
      ) : null}

      {sheet?.kind === "heat" ? (
        <HeatSheet
          cows={group.cows}
          initial={sheet.picked}
          pending={pending}
          onClose={() => setSheet(undefined)}
          onStanding={(cow, standing) =>
            run(
              () => logHeat({ animalId: cow.id, standing }),
              `${cow.label}: ${standing ? "standing heat" : "heat patch"} logged`,
              {
                undo: (result) => {
                  const heatId = result.id;
                  return heatId === undefined
                    ? undefined
                    : { run: () => undoHeat({ heatId }), said: "Heat taken back" };
                },
              },
            )
          }
          onBred={(cow) => setSheet({ kind: "bull", id: cow.id, mode: "breed", tag: cow.label })}
          onPlan={(cow) => setSheet({ kind: "bull", id: cow.id, mode: "plan", tag: cow.label })}
        />
      ) : null}

      {sheet?.kind === "bull" ? (
        <Modal
          title={sheet.mode === "plan" ? `Bull for ${sheet.tag}` : `Breed ${sheet.tag}`}
          onClose={() => setSheet(undefined)}
        >
          <BullPicker
            cow={
              cowFor(sheet.id) ?? {
                id: sheet.id as BreederCow["id"],
                tag: sheet.tag,
                label: sheet.tag,
              }
            }
            tank={group.tank}
            mode={sheet.mode}
            pending={pending}
            onCancel={() => setSheet(undefined)}
            onSubmit={(choice) =>
              sheet.mode === "plan"
                ? run(
                    () => planBull({ animalId: sheet.id, ...choice }),
                    choice.strawId === undefined
                      ? `${sheet.tag}: plan taken off`
                      : `${sheet.tag}: bull planned`,
                    {
                      undo: () => {
                        const cow = cowFor(sheet.id);
                        const before = cow === undefined ? undefined : planBefore(cow);
                        return before === undefined
                          ? undefined
                          : {
                              run: () => planBull({ animalId: sheet.id, ...before }),
                              said: "Plan put back",
                            };
                      },
                    },
                  )
                : run(
                    () => markBred({ animalId: sheet.id, ...choice }),
                    `${sheet.tag} marked bred`,
                    {
                      undo: (result) => {
                        const breedingId = result.id;
                        return breedingId === undefined
                          ? undefined
                          : {
                              run: () => undoBred({ breedingId, drew: result.drew === true }),
                              said: "Breeding taken back",
                            };
                      },
                    },
                  )
            }
          />
        </Modal>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------------ */

/** The groups still ahead, the way he draws them on the board: CIDR in, Lut, AI days. */
function GroupsStrip({ groups }: { readonly groups: OfficeView["groups"] }) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const open = groups
    .map((group) => ({
      group,
      cidr: groupDay(group, STEP_DAYS.cidr_in),
      lut: groupDay(group, STEP_DAYS.lutalyse),
      from: groupDay(group, BREEDING_DAYS.from),
      to: groupDay(group, BREEDING_DAYS.to),
    }))
    .filter((row) => row.to.getTime() >= today.getTime())
    .slice(0, 3);
  if (open.length === 0) return null;
  // Dad's whiteboard: CIDR IN, Lut and AI across the top, one row a group.
  const cell = "px-3 py-1";
  return (
    <table aria-label="Groups ahead" className="w-full shrink-0 border border-rule text-left">
      <thead className="bg-raised text-base font-semibold text-muted">
        <tr>
          <th scope="col" className={cell}>
            CIDR in
          </th>
          <th scope="col" className={cell}>
            Lut
          </th>
          <th scope="col" className={cell}>
            AI
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-rule whitespace-nowrap font-heading text-xl font-semibold tabular-nums text-ink">
        {open.map(({ group, cidr, lut, from, to }) => (
          <tr key={group.id} aria-label={group.name}>
            <td className={cell}>{md(cidr)}</td>
            <td className={cell}>{md(lut)}</td>
            <td className={cell}>
              {md(from)}–{from.getMonth() === to.getMonth() ? to.getDate() : md(to)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const NO_TANK = "No tank written down";

function tanksOf(tank: readonly TankLine[]) {
  const byTank = new Map<string, TankLine[]>();
  for (const line of tank) {
    const name = line.tank ?? NO_TANK;
    byTank.set(name, [...(byTank.get(name) ?? []), line]);
  }
  return [...byTank.entries()]
    .map(([name, lines]) => ({
      name,
      lines,
      straws: lines.reduce((total, line) => total + line.strawsOnHand, 0),
    }))
    .sort(
      (a, b) =>
        Number(a.name === NO_TANK) - Number(b.name === NO_TANK) || a.name.localeCompare(b.name),
    );
}

/** Each tank as a tile with its straw count: a tap opens that tank. */
function TankTiles({
  tank,
  onOpen,
}: {
  readonly tank: readonly TankLine[];
  readonly onOpen: (name: string) => void;
}) {
  const tanks = useMemo(() => tanksOf(tank), [tank]);
  if (tanks.length === 0) return <p className="text-base text-muted">No straws on file.</p>;
  return (
    <ul className="grid grid-cols-3 gap-1.5">
      {tanks.map((one) => (
        <li key={one.name}>
          <button
            type="button"
            onClick={() => onOpen(one.name)}
            className="flex h-full w-full flex-col items-start border border-edge bg-canvas px-3 py-1 text-left hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            <span className="line-clamp-2 w-full text-base font-semibold leading-tight text-ink [overflow-wrap:anywhere]">
              {one.name === NO_TANK ? "Unsorted" : tankName(one.name)}
            </span>
            <span className="font-heading text-3xl font-semibold leading-tight tabular-nums text-ink">
              {one.straws}
            </span>
            <span className="text-base text-muted">
              {one.lines.length} {one.lines.length === 1 ? "cane" : "canes"}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Hay dropped off, counted with + and −: no keyboard anywhere. */
function HayStrip({
  hay,
  pending,
  onPut,
}: {
  readonly hay: NonNullable<OfficeView["hay"]>;
  readonly pending: boolean;
  readonly onPut: (quantity: number, vendor: string) => void;
}) {
  // From nothing (audit E6): a default count was a load of hay one stray tap could write.
  const [count, setCount] = useState(0);
  const [vendor, setVendor] = useState<string>(
    hay.lastVendorId ?? (hay.vendors.length === 1 ? hay.vendors[0]!.id : ""),
  );
  /** "Someone else" was tapped: the whole list, for the one time it is nobody recent. */
  const [everyone, setEveryone] = useState(false);
  // The same wording as the feed screens: "1 round bale", "10 round bales".
  const words = (n: number) => amountWords(n, hay.unit as Unit);
  const step = (by: number) => setCount((value) => Math.min(500, Math.max(0, value + by)));

  return (
    <div className="flex shrink-0 flex-col gap-1">
      <Sub>
        Hay came
        {hay.last === undefined
          ? ""
          : ` · last ${hay.last.quantity} on ${md(new Date(hay.last.on))}`}
      </Sub>
      <div className="flex items-center gap-2">
        <Button
          aria-label="One fewer"
          disabled={pending || count <= 0}
          why={count <= 0 ? "None to take off" : undefined}
          onClick={() => step(-1)}
        >
          <Minus aria-hidden size={22} weight="bold" />
        </Button>
        <output
          aria-live="polite"
          className="min-w-14 text-center font-heading text-4xl font-semibold tabular-nums text-ink"
        >
          {count}
        </output>
        <Button aria-label="One more" disabled={pending} onClick={() => step(1)}>
          <Plus aria-hidden size={22} weight="bold" />
        </Button>
        <Button
          variant="primary"
          className="min-w-0 flex-1"
          disabled={pending || count === 0}
          aria-describedby={count === 0 ? "hay-count-first" : undefined}
          onClick={() => {
            onPut(count, vendor);
            setCount(0);
          }}
        >
          Put in<span className="sr-only"> {words(count)}</span>
        </Button>
      </div>
      {count === 0 ? (
        <p id="hay-count-first" className="text-base text-muted">
          Count the bales with + first.
        </p>
      ) : null}
      {hay.vendors.length < 2 ? null : (
        <div role="group" aria-label="Brought by" className="flex flex-wrap items-center gap-1.5">
          {hay.recent.map((one) => (
            <button
              key={one.id}
              type="button"
              aria-pressed={vendor === one.id}
              onClick={() => setVendor(vendor === one.id ? "" : one.id)}
              className={`${CHIP} ${vendor === one.id ? "!border-action !bg-action/10" : ""}`}
            >
              {vendor === one.id ? <Check aria-hidden size={18} weight="bold" /> : null}
              {one.name}
            </button>
          ))}
          {everyone ? (
            <select
              aria-label="Someone else brought it"
              value={hay.recent.some((one) => one.id === vendor) ? "" : vendor}
              onChange={(event) => setVendor(event.target.value)}
              className={`${FIELD} !min-h-12 text-base`}
            >
              <option value="">Pick who brought it…</option>
              {hay.vendors.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.name}
                </option>
              ))}
            </select>
          ) : (
            <button type="button" className={CHIP} onClick={() => setEveryone(true)}>
              Someone else
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Typing a line on the board: still possible, never needed. */
function NoteSheet({
  pending,
  onClose,
  onPut,
}: {
  readonly pending: boolean;
  readonly onClose: () => void;
  readonly onPut: (body: string) => void;
}) {
  const [draft, setDraft] = useState("");
  return (
    <Modal title="Write on the board" onClose={onClose}>
      <textarea
        autoFocus
        aria-label="Write on the board"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        rows={3}
        maxLength={500}
        placeholder="Butch picks up the 20th."
        className="w-full border-2 border-edge bg-panel p-3 text-density text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
      />
      {draft.trim() === "" ? (
        <p className="text-base text-muted">Type a note to put it up on the board.</p>
      ) : pending ? (
        <p className="text-base text-muted">Putting it up…</p>
      ) : null}
      <div className="flex gap-3">
        <Button
          variant="primary"
          disabled={pending || draft.trim() === ""}
          why={draft.trim() === "" ? "Type the note first" : undefined}
          onClick={() => onPut(draft)}
        >
          Put it up
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </Modal>
  );
}

/** Every cane, one tank at a time; the box is there for finding a bull. */
function TankSheet({
  tank,
  first,
  onClose,
}: {
  readonly tank: readonly TankLine[];
  readonly first?: string | undefined;
  readonly onClose: () => void;
}) {
  const tanks = useMemo(() => tanksOf(tank), [tank]);
  const [which, setWhich] = useState<string | undefined>(first);
  const [query, setQuery] = useHashSearch("q");
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const lines = tank
    .filter(
      (line) => query.trim() !== "" || which === undefined || (line.tank ?? NO_TANK) === which,
    )
    .filter((line) => {
      const text = `${line.sireName} ${line.owner ?? "ours znt"} ${line.where ?? ""}`.toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .sort(
      (a, b) =>
        Number(a.owner !== undefined) - Number(b.owner !== undefined) ||
        (a.owner ?? "").localeCompare(b.owner ?? "") ||
        a.sireName.localeCompare(b.sireName),
    );
  return (
    <Modal title="Tank" size="wide" onClose={onClose}>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={which === undefined}
          onClick={() => setWhich(undefined)}
          className={`${CHIP} ${which === undefined ? "!border-action !bg-action/10" : ""}`}
        >
          All
        </button>
        {tanks.map((one) => (
          <button
            key={one.name}
            type="button"
            aria-pressed={which === one.name}
            onClick={() => setWhich(one.name)}
            className={`${CHIP} ${which === one.name ? "!border-action !bg-action/10" : ""}`}
          >
            {one.name === NO_TANK ? "Unsorted" : tankName(one.name)}
            <span className="tabular-nums text-muted">{one.straws}</span>
          </button>
        ))}
      </div>
      <input
        type="search"
        aria-label="Find a bull or an owner"
        placeholder="Find a bull or an owner"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className={FIELD}
      />
      {lines.length === 0 ? (
        <p className="text-density text-muted">Nothing matches that. Try part of the name.</p>
      ) : (
        <ul className="flex max-h-[50dvh] flex-col divide-y divide-rule overflow-y-auto border border-rule">
          {lines.map((line) => (
            <li key={line.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="flex min-w-0 flex-col">
                <span className="text-density font-semibold text-ink">{line.sireName}</span>
                <span className="text-base text-muted">
                  {[line.owner ?? "Ours", line.where].filter(Boolean).join(", ")}
                </span>
              </span>
              <span
                className={`font-heading text-3xl font-semibold tabular-nums ${line.low ? "text-danger" : "text-ink"}`}
              >
                {line.strawsOnHand}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

/** Tap her tag, then say what you saw. */
/** The state word and its chip for a cow on the board. */
function stateOf(cow: BreederCow): { readonly kind: StatusKind; readonly label: string } {
  if (cow.heat === "standing") return { kind: "heat", label: "Standing" };
  if (cow.heat === "patch") return { kind: "heat", label: "Heat" };
  if (cow.done) return { kind: "done", label: "Bred" };
  return { kind: "neutral", label: "Open" };
}

/**
 * One cow on the roster: her ear tag in its color, large, and what the farm
 * calls her. A customer's cow leads with the owner's name and says her tag
 * under it; ours lead with our name. Never "Theirs": with no owner on file the
 * tag is the line.
 */
function RosterTile({ cow, onPick }: { readonly cow: BreederCow; readonly onPick: () => void }) {
  const state = stateOf(cow);
  const hasOwner = !cow.ours && cow.owner !== undefined && cow.owner !== "";
  return (
    <button
      type="button"
      onClick={onPick}
      aria-label={`${hasOwner ? `${cow.owner}, ${cow.tag}` : cow.label}: ${state.label}. Log a heat`}
      className="flex min-h-[4.5rem] w-full items-center gap-3 border-2 border-edge bg-canvas px-3 py-2 text-left text-ink hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action disabled:opacity-50"
    >
      <EarTag animal={cow.tile} size="md" />
      <span className="flex min-w-0 flex-1 flex-col">
        {hasOwner ? (
          <>
            <span data-owner className="truncate text-lg font-semibold">
              {cow.owner}
            </span>
            <span className="truncate text-base text-muted">{cow.tag}</span>
          </>
        ) : cow.label === cow.tag ? null : (
          <span className="truncate text-lg font-semibold">{cow.label}</span>
        )}
      </span>
      <StatusChip kind={state.kind} label={state.label} className="shrink-0" />
    </button>
  );
}

function HeatSheet({
  cows,
  initial,
  pending,
  onClose,
  onStanding,
  onBred,
  onPlan,
}: {
  readonly cows: readonly BreederCow[];
  /** A cow picked before the sheet opened (her tile on the board). */
  readonly initial?: string | undefined;
  readonly pending: boolean;
  readonly onClose: () => void;
  readonly onStanding: (cow: BreederCow, standing: boolean) => void;
  readonly onBred: (cow: BreederCow) => void;
  readonly onPlan: (cow: BreederCow) => void;
}) {
  const [picked, setPicked] = useState<string | undefined>(initial);
  const cow = cows.find((candidate) => candidate.id === picked);
  const bands = useMemo(() => {
    const byOwner = new Map<string, BreederCow[]>();
    for (const c of cows) {
      const key = c.owner ?? (c.ours ? "Ours" : "Theirs");
      byOwner.set(key, [...(byOwner.get(key) ?? []), c]);
    }
    return [...byOwner].sort(([a], [b]) =>
      a === "Ours" ? -1 : b === "Ours" ? 1 : a.localeCompare(b),
    );
  }, [cows]);

  return (
    <Modal title="Log a heat" size="wide" onClose={onClose}>
      {cow === undefined ? (
        <p className="text-density text-muted">Tap her tag.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2 border-2 border-action p-2">
          <RowTag animal={cow.tile} />
          <span className="mr-2 flex flex-col">
            <span className="font-heading text-3xl font-semibold text-ink">{cow.label}</span>
            <span className="text-base text-muted">
              {cow.sire === undefined ? "No bull planned" : `Planned: ${cow.sire}`}
            </span>
          </span>
          <Button variant="primary" disabled={pending} onClick={() => onStanding(cow, true)}>
            <Eye aria-hidden size={20} weight="bold" />
            Standing
          </Button>
          <Button disabled={pending} onClick={() => onStanding(cow, false)}>
            <Hand aria-hidden size={20} weight="bold" />
            Heat patch
          </Button>
          <Button disabled={pending} onClick={() => onBred(cow)}>
            Bred her
          </Button>
          <Button disabled={pending} onClick={() => onPlan(cow)}>
            {cow.sire === undefined ? "Plan her bull" : "Change bull"}
          </Button>
        </div>
      )}
      <div className="flex max-h-[52dvh] flex-col gap-3 overflow-y-auto">
        {bands.map(([owner, list]) => (
          <div key={owner} className="flex flex-col gap-1.5">
            <Sub>
              {owner} <span className="font-normal tabular-nums">· {list.length}</span>
            </Sub>
            <div className="flex flex-wrap gap-1.5">
              {list.map((candidate) => {
                const chosen = candidate.id === picked;
                const state =
                  candidate.heat === "standing"
                    ? "Standing"
                    : candidate.heat === "patch"
                      ? "Heat"
                      : candidate.done
                        ? "Bred"
                        : undefined;
                return (
                  <button
                    key={candidate.id}
                    type="button"
                    aria-pressed={chosen}
                    aria-label={`${candidate.label}${state === undefined ? "" : `, ${state}`}`}
                    onClick={() => setPicked(chosen ? undefined : candidate.id)}
                    className={`flex min-w-16 flex-col items-stretch overflow-hidden border-2 text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action ${
                      chosen
                        ? "border-action ring-4 ring-action/40"
                        : candidate.heat === "standing"
                          ? "border-danger"
                          : candidate.heat === "patch"
                            ? "border-action"
                            : candidate.done
                              ? "border-rule opacity-60"
                              : "border-edge"
                    }`}
                  >
                    <EarTag animal={candidate.tile} />
                    {state === undefined ? null : (
                      <span className="bg-canvas px-1 text-center text-base font-semibold text-ink">
                        {state}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
