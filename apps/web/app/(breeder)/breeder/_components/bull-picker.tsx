"use client";

import { useId, useState } from "react";
import { Check } from "@phosphor-icons/react/dist/ssr";

import { Button } from "@galaxy-farm/ui";

import type { BreederCow, BreederStraw } from "@/lib/breeder-store";

/**
 * Her bull plan as it stands, in the shape `planBull` takes: what the Undo on
 * a new plan writes back. Undefined when the plan only names a sire that is
 * not in our tank, because this page has no way to write that name back.
 */
export function planBefore(
  cow: Pick<BreederCow, "sire" | "strawId">,
): { readonly strawId?: string } | undefined {
  if (cow.strawId !== undefined) return { strawId: cow.strawId };
  return cow.sire === undefined ? {} : undefined;
}

/**
 * Picking her bull, for breeding her now or planning ahead. Big rows to tap,
 * the planned bull first, and only the canes she can have: ours, and her own
 * owner's. A note is there for whatever does not fit, and never required.
 *
 * Drawn inside a sheet. The list runs the sheet's height with no box of its
 * own to scroll; the search holds to the top and the button that saves holds
 * to the bottom, so "Bred to" is on screen from the first tap (audit B25).
 */

const SEARCH_FROM = 8;

export function BullPicker({
  cow,
  tank,
  mode,
  pending,
  onSubmit,
  onCancel,
}: {
  readonly cow: Pick<BreederCow, "id" | "tag" | "ownerId" | "strawId" | "sire"> & {
    readonly label?: string | undefined;
    /** Her owner's name, to say whose a customer's straws are. */
    readonly owner?: string | undefined;
  };
  readonly tank: readonly BreederStraw[];
  readonly mode: "breed" | "plan";
  readonly pending: boolean;
  readonly onSubmit: (choice: { strawId?: string; note?: string }) => void;
  readonly onCancel: () => void;
}) {
  const [chosen, setChosen] = useState<string | undefined>(cow.strawId);
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");
  const [noting, setNoting] = useState(false);
  const id = useId();

  const hers = tank
    .filter((straw) => straw.ownerId === undefined || straw.ownerId === cow.ownerId)
    // Planned first, then her owner's own, then ours.
    .sort(
      (a, b) =>
        Number(b.id === cow.strawId) - Number(a.id === cow.strawId) ||
        Number(b.ownerId !== undefined) - Number(a.ownerId !== undefined) ||
        a.sireName.localeCompare(b.sireName),
    );
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = hers.filter((straw) =>
    words.every((word) => `${straw.sireName} ${straw.where ?? ""}`.toLowerCase().includes(word)),
  );
  const picked = hers.find((straw) => straw.id === chosen);

  const label =
    mode === "plan"
      ? picked === undefined
        ? "Take the plan off"
        : `Plan ${picked.sireName}`
      : picked === undefined
        ? cow.sire === undefined
          ? "Mark bred"
          : `Bred to ${cow.sire}`
        : `Bred to ${picked.sireName}`;

  return (
    <div
      className="flex flex-col gap-3"
      role="group"
      // The sheet it sits in carries the same words as its title.
      aria-label={
        mode === "plan" ? `Bull for ${cow.label ?? cow.tag}` : `Breed ${cow.label ?? cow.tag}`
      }
    >
      {hers.length === 0 ? (
        <p className="text-density text-muted">
          {cow.sire === undefined
            ? "No straws in the tank for her."
            : `Planned: ${cow.sire}, not in our tank.`}
        </p>
      ) : (
        <>
          {hers.length < SEARCH_FROM ? null : (
            <div className="sticky -top-1 z-10 -mx-1 -mt-1 flex flex-col gap-1 border-b border-rule bg-panel px-1 pb-3 pt-1">
              <label htmlFor={`${id}-find`} className="text-density font-semibold text-ink">
                Find a bull
              </label>
              <input
                id={`${id}-find`}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="min-h-target w-full rounded-density border-2 border-edge bg-panel px-3 text-density text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
              />
            </div>
          )}
          <ul className="flex flex-col gap-2" aria-label="Bulls">
            {shown.map((straw) => {
              const on = straw.id === chosen;
              return (
                <li key={straw.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => setChosen(on ? undefined : straw.id)}
                    className={`flex min-h-target w-full items-center justify-between gap-3 rounded-density border-2 px-density py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action ${
                      on ? "border-action bg-action/10" : "border-rule bg-panel"
                    }`}
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="text-density font-semibold text-ink">
                        {on ? (
                          <Check
                            aria-hidden
                            size={18}
                            weight="bold"
                            className="mr-1 inline-block align-[-0.15em]"
                          />
                        ) : null}
                        {straw.sireName}
                        {straw.id === cow.strawId ? (
                          <span className="font-normal text-muted"> (planned)</span>
                        ) : null}
                      </span>
                      <span className="text-sm text-muted">
                        {[
                          straw.ownerId === undefined
                            ? "Ours"
                            : cow.owner === undefined || cow.owner === "Ours"
                              ? "Her owner's"
                              : `${cow.owner}'s`,
                          straw.where,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </span>
                    </span>
                    <span className="shrink-0 text-density tabular-nums text-muted">
                      {straw.strawsOnHand} left
                    </span>
                  </button>
                </li>
              );
            })}
            {shown.length === 0 ? (
              <li className="text-density text-muted">No bull matches that.</li>
            ) : null}
          </ul>
        </>
      )}

      {mode === "breed" ? (
        noting ? (
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-note`} className="text-density font-semibold text-ink">
              Note
            </label>
            <textarea
              id={`${id}-note`}
              rows={2}
              maxLength={500}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className="w-full rounded-density border-2 border-edge bg-panel p-3 text-density text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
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

      <div className="sticky -bottom-1 z-10 -mx-1 -mb-1 flex flex-wrap items-center gap-3 border-t border-rule bg-panel px-1 pb-4 pt-3">
        <Button
          variant="primary"
          disabled={pending}
          onClick={() =>
            onSubmit({
              ...(chosen === undefined ? {} : { strawId: chosen }),
              ...(note.trim() === "" ? {} : { note: note.trim() }),
            })
          }
        >
          {label}
        </Button>
        <Button disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
