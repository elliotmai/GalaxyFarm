"use client";

import { type KeyboardEvent, useId, useState } from "react";
import { Check } from "@phosphor-icons/react/dist/ssr";

import { Button, type SearchOption } from "@galaxy-farm/ui";
import type { BreedingMethod } from "@galaxy-farm/module-cattle";

import type { BreederStraw } from "@/lib/breeder-store";

/**
 * The one bull picker (redesign: pain 3). Used by the breeding group's heat
 * sheet, the cow screens and the breeding log. Two ways to use it:
 *
 * - Self-contained (`onSubmit` given): the heat sheet's "Mark bred", drawn
 *   inside a sheet that already names the cow. Her straws (Planned, her
 *   owner's, Ours) run the sheet's full height with no box of their own to
 *   scroll; the search stays at the top and the button that saves stays at the
 *   bottom (audit B12, B25). A bull is optional: "Mark bred" with none picked
 *   saves without one. `mode="name"` is the same sheet for a cow already bred,
 *   whose bull is read off his paper sheet afterwards (AI-R3): it saves the
 *   bull and nothing else, and with `typed` takes a name that is in no tank.
 * - Embedded (no `onSubmit`): one field inside someone else's form, the breeding
 *   log's sire. The caller passes the options it already builds (the tank for
 *   AI, bulls here and ancestors on the papers, per method), owns the value, and
 *   saves. Sections are the options' groups ("In the tank", "Bulls here", "On
 *   the papers"). A bull typed in that is on file nowhere goes through "Type a
 *   bull" and "Use this bull", so nothing is chosen by typing and walking away.
 *
 * The value is the breeding log's own sire encoding (`straw:<id>`, `bull:<id>`,
 * `external:<id>`, or a name typed in; see `lib/sires.ts`), so the log's
 * drawing, color and save logic reads the same string either way.
 *
 * Plain props, no data reads: the caller passes the rows it already has.
 */
export interface BullPickerCow {
  readonly id: string;
  /** The cow's name as the farm says it, for the title. */
  readonly label: string;
  readonly ownerId?: string | undefined;
  /** Her owner's name, to head their straws: "Bob Waller's straws". */
  readonly ownerName?: string | undefined;
  /** The straw planned for her, if any. */
  readonly strawId?: string | undefined;
  /** The bull planned for her, by name, when it is not in the tank. */
  readonly sire?: string | undefined;
}

/** What a self-contained picker reports. `strawId` alone is what the heat sheet reads. */
export interface BullPickerChoice {
  readonly strawId?: string;
  /** A bull on file or typed in, by name, when it is not a straw. */
  readonly sireName?: string;
  readonly note?: string;
}

export interface BullPickerProps {
  /** The cow the choice is for (heat sheet, cow screens). Absent in the breeding log. */
  readonly cow?: BullPickerCow | undefined;
  /** The tank, for a self-contained pick. The breeding log passes its options instead. */
  readonly tank?: readonly BreederStraw[];
  readonly mode?: "breed" | "plan" | "name";
  readonly pending?: boolean;
  /** Self-contained: the picker carries its own buttons and reports the choice. */
  readonly onSubmit?: (choice: BullPickerChoice) => void;
  readonly onCancel?: () => void;
  /** Embedded: what can be picked, already filtered for the method. */
  readonly options?: readonly SearchOption[];
  /** Embedded: which service this is, for the hint and for "Not recorded" on an embryo. */
  readonly method?: BreedingMethod;
  /** Offer "Type a bull" for a sire who is in none of the rows. */
  readonly typed?: boolean;
  /** Embedded: the field's label, above the choices. */
  readonly label?: string;
  /** Embedded: the value, in the sire encoding. "" or undefined is none. */
  readonly value?: string | undefined;
  readonly onChange?: (value: string) => void;
}

/** One choice on screen, however it came: a straw in the tank, a bull, an ancestor or a name. */
export interface PickerRow {
  readonly value: string;
  readonly name: string;
  readonly sub?: string | undefined;
  readonly end?: string | undefined;
  readonly section: string;
  /** What the search box matches against. */
  readonly search: string;
}

export interface PickerSection {
  readonly title: string;
  readonly rows: readonly PickerRow[];
}

const STRAW = "straw:";
const ENCODED = /^(straw|bull|external):/;
const SEARCH_FROM = 8;

const HINT: Record<BreedingMethod, string> = {
  AI: "A straw from the tank, a bull on file, or a name typed in.",
  natural: "A leased or neighbor's bull can be typed in.",
  ET: "Off the embryo's papers. Can be left out.",
};

/**
 * Every row the picker can show, in the order it shows them.
 *
 * The heat sheet's straws are split by who they belong to, the planned one
 * first. Embedded options keep the order the caller gave them. Pure, so the
 * sections and the owner rule can be tested without a browser.
 */
export function pickerRows({
  cow,
  tank,
  options,
}: {
  readonly cow?: BullPickerCow | undefined;
  readonly tank: readonly BreederStraw[];
  readonly options: readonly SearchOption[];
}): PickerRow[] {
  // A cow's own straws, and the farm's: a customer's straws are hers alone.
  const eligible =
    cow === undefined
      ? tank
      : tank.filter((straw) => straw.ownerId === undefined || straw.ownerId === cow.ownerId);
  const planned = eligible.filter((straw) => cow !== undefined && straw.id === cow.strawId);
  const hers = eligible.filter((straw) => straw.ownerId !== undefined && !planned.includes(straw));
  const ours = eligible.filter((straw) => straw.ownerId === undefined && !planned.includes(straw));

  const straw = (entry: BreederStraw, section: string): PickerRow => ({
    value: `${STRAW}${entry.id}`,
    name: entry.sireName,
    // Whose it is heads the section; the row says where in the tank.
    sub: entry.where,
    end: `${entry.strawsOnHand} left`,
    section,
    search: `${entry.sireName} ${entry.where ?? ""}`,
  });

  return [
    ...planned.map((entry) => straw(entry, "Planned")),
    ...hers.map((entry) =>
      straw(
        entry,
        cow?.ownerName === undefined ? "Her owner's straws" : `${cow.ownerName}'s straws`,
      ),
    ),
    ...ours.map((entry) => straw(entry, "Ours")),
    ...options.map((option): PickerRow => ({
      value: option.value,
      name: option.label,
      sub: option.detail,
      section: option.group ?? "",
      search: `${option.label} ${option.detail ?? ""}`,
    })),
  ];
}

/** Every word typed has to appear, in any order, in the row's search text. */
export function filterRows(rows: readonly PickerRow[], query: string): PickerRow[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...rows];
  return rows.filter((row) => {
    const text = row.search.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** Rows under their section, in the order each section first appears. */
export function groupRows(rows: readonly PickerRow[]): PickerSection[] {
  const sections = new Map<string, PickerRow[]>();
  for (const row of rows) {
    const list = sections.get(row.section);
    if (list === undefined) sections.set(row.section, [row]);
    else list.push(row);
  }
  return Array.from(sections, ([title, list]) => ({ title, rows: list }));
}

export function BullPicker({
  cow,
  tank = [],
  mode = "breed",
  pending = false,
  onSubmit,
  onCancel,
  options,
  method,
  typed = false,
  label,
  value,
  onChange,
}: BullPickerProps) {
  const id = useId();
  const submit = onSubmit;
  const embedded = submit === undefined;

  const [internal, setInternal] = useState(
    cow?.strawId === undefined ? "" : `${STRAW}${cow.strawId}`,
  );
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");
  const [noting, setNoting] = useState(false);
  const [draft, setDraft] = useState("");

  const controlled = value !== undefined;
  const current = controlled ? value : internal;
  function choose(next: string) {
    if (!controlled) setInternal(next);
    onChange?.(next);
  }

  const rows = pickerRows({ cow, tank, options: options ?? [] });
  const sections = groupRows(filterRows(rows, query));
  const picked = current === "" ? undefined : rows.find((row) => row.value === current);
  // A value that is no row: a name typed in, or a bull on file who is not in this list.
  const unlisted = current !== "" && picked === undefined;
  const pickedName = picked?.name ?? (unlisted && !ENCODED.test(current) ? current : undefined);

  const buttonLabel =
    mode === "name"
      ? pickedName === undefined
        ? "Save with no bull"
        : `Save ${pickedName}`
      : mode === "plan"
        ? picked === undefined
          ? "Take the plan off"
          : `Plan ${picked.name}`
        : picked === undefined
          ? cow?.sire === undefined
            ? "Mark bred"
            : `Bred to ${cow.sire}`
          : `Bred to ${picked.name}`;

  const heading = embedded
    ? label
    : cow === undefined
      ? undefined
      : mode !== "breed"
        ? `Bull for ${cow.label}`
        : `Breed ${cow.label}`;

  function useDraft() {
    if (draft.trim() === "") return;
    choose(draft.trim());
    setDraft("");
  }

  function noEnter(event: KeyboardEvent<HTMLInputElement>) {
    // Inside the breeding form, Enter in a field would save the whole form.
    if (event.key !== "Enter") return;
    event.preventDefault();
  }

  function row(entry: PickerRow) {
    const on = entry.value === current;
    return (
      <li key={entry.value}>
        <button
          type="button"
          aria-pressed={on}
          onClick={() => choose(on ? "" : entry.value)}
          className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-density border-2 px-density py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action ${
            on ? "border-action bg-action/10" : "border-rule bg-panel"
          }`}
        >
          <span className="flex min-w-0 flex-col">
            <span className="font-semibold text-ink">
              {on ? (
                <Check aria-hidden="true" weight="bold" className="mr-1 inline size-4" />
              ) : null}
              {entry.name}
            </span>
            {entry.sub === undefined || entry.sub === "" ? null : (
              <span className="text-sm text-muted">{entry.sub}</span>
            )}
          </span>
          {entry.end === undefined ? null : (
            <span className="shrink-0 tabular-nums text-muted">{entry.end}</span>
          )}
        </button>
      </li>
    );
  }

  const none = rows.length === 0;

  return (
    <div
      className={embedded ? "flex flex-col gap-2" : "flex flex-col gap-3"}
      role="group"
      // On its own it sits in a sheet whose title already names the cow.
      {...(heading === undefined
        ? {}
        : embedded
          ? { "aria-labelledby": `${id}-title` }
          : { "aria-label": heading })}
    >
      {heading === undefined || !embedded ? null : (
        <p id={`${id}-title`} className="font-semibold text-ink">
          {heading}
        </p>
      )}
      {embedded && method !== undefined ? (
        <p className="text-sm text-muted">{HINT[method]}</p>
      ) : null}
      {embedded && method === "ET" ? (
        <div>
          <button
            type="button"
            aria-pressed={current === ""}
            onClick={() => choose("")}
            className={`flex min-h-11 w-full items-center rounded-density border-2 px-density py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action ${
              current === ""
                ? "border-action bg-action/10 font-semibold text-ink"
                : "border-rule bg-panel text-ink"
            }`}
          >
            {current === "" ? (
              <Check aria-hidden="true" weight="bold" className="mr-1 inline size-4" />
            ) : null}
            Not recorded
          </button>
        </div>
      ) : null}

      {none ? (
        <p className="text-muted">
          {!embedded
            ? cow?.sire !== undefined
              ? `Planned: ${cow.sire}, not in our tank.`
              : typed
                ? "No straws in the tank for her. Type the bull's name below."
                : "No straws in the tank for her. Mark her bred without a bull, or add the straws first."
            : typed
              ? "Nothing on file for this service yet. Type the bull's name below."
              : "Nothing on file for this service yet."}
        </p>
      ) : (
        <>
          {rows.length < SEARCH_FROM ? null : (
            <div
              className={
                embedded
                  ? "flex flex-col gap-1"
                  : "sticky -top-1 z-10 -mx-1 -mt-1 flex flex-col gap-1 border-b border-rule bg-panel px-1 pb-3 pt-1"
              }
            >
              <label htmlFor={`${id}-find`} className="font-semibold text-ink">
                Find a bull
              </label>
              <input
                id={`${id}-find`}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={noEnter}
                className="min-h-11 w-full rounded-density border-2 border-edge bg-panel px-3 text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
              />
            </div>
          )}
          <div
            // In a form the list keeps to a box; in its own sheet the sheet scrolls.
            className={
              embedded ? "flex max-h-96 flex-col gap-4 overflow-y-auto" : "flex flex-col gap-4"
            }
            aria-label="Bulls"
          >
            {sections.map((group) => (
              <section
                key={group.title}
                aria-label={group.title === "" ? "Bulls" : group.title}
                className="flex flex-col gap-2"
              >
                {group.title === "" ? null : (
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                    {group.title}
                  </h3>
                )}
                <ul className="flex flex-col gap-2">{group.rows.map(row)}</ul>
              </section>
            ))}
            {sections.length === 0 && !none ? (
              <p className="text-muted">No bull matches that.</p>
            ) : null}
          </div>
        </>
      )}

      {typed ? (
        <section aria-label="Not in the tank" className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
            Not in the tank
          </h3>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-type`} className="font-semibold text-ink">
              Type a bull
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id={`${id}-type`}
                type="text"
                autoComplete="off"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  useDraft();
                }}
                className="min-h-11 min-w-0 flex-1 rounded-density border-2 border-edge bg-panel px-3 text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
              />
              <Button
                disabled={draft.trim() === ""}
                why={"Type a bull's name first"}
                onClick={useDraft}
              >
                Use this bull
              </Button>
            </div>
          </div>
          {unlisted ? (
            <p role="status" className="text-sm text-ink">
              {ENCODED.test(current)
                ? "A bull on file, not in this list."
                : `Using ${current}, not on file.`}
            </p>
          ) : null}
        </section>
      ) : null}

      {!embedded && mode === "breed" ? (
        noting ? (
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-note`} className="font-semibold text-ink">
              Note
            </label>
            <textarea
              id={`${id}-note`}
              rows={2}
              maxLength={500}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className="w-full rounded-density border-2 border-edge bg-panel p-3 text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
            />
          </div>
        ) : (
          <div>
            <Button variant="ghost" onClick={() => setNoting(true)}>
              Add a note
            </Button>
          </div>
        )
      ) : null}

      {submit === undefined ? null : (
        // Held at the bottom of the sheet, so the button that saves is on
        // screen from the first tap however long the tank is.
        <div className="sticky -bottom-1 z-10 -mx-1 -mb-1 flex flex-wrap items-center gap-3 border-t border-rule bg-panel px-1 pb-4 pt-3">
          <Button
            variant="primary"
            disabled={pending}
            onClick={() => {
              const straw = current.startsWith(STRAW) ? current.slice(STRAW.length) : undefined;
              submit({
                ...(straw === undefined ? {} : { strawId: straw }),
                ...(straw !== undefined || pickedName === undefined
                  ? {}
                  : { sireName: pickedName }),
                ...(note.trim() === "" ? {} : { note: note.trim() }),
              });
            }}
          >
            {buttonLabel}
          </Button>
          <Button disabled={pending} onClick={onCancel}>
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}
