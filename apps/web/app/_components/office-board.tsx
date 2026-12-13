"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { Button, ReadState } from "@galaxy-farm/ui";

import { addOfficeNote, pinOfficeNote, wipeOfficeNote } from "@/app/(breeder)/breeder/_actions";
import { TryAgain } from "@/app/_components/keep-last-good";
import type { OfficeNote } from "@/lib/office-store";

/**
 * The office whiteboard: write a line, pin what has to stay up, wipe what is
 * done. A wipe can be undone straight after, the way a smudge on the real
 * board can be written back.
 */

/**
 * When a note went up, in the farm's zone. Without it the device's own zone is
 * used, which is what made the server and the browser disagree (audit A27).
 */
export function when(date: Date, timeZone?: string): string {
  return new Date(date).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  });
}

export function OfficeBoard({
  notes,
  unavailable = false,
  titled = true,
  timeZone,
}: {
  readonly notes: readonly OfficeNote[];
  readonly unavailable?: boolean;
  /** False where the surrounding card already names the board, so it is not said twice. */
  readonly titled?: boolean;
  /** The farm's zone for the note times. Pass it wherever the server draws the board. */
  readonly timeZone?: string | undefined;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState("");
  const [said, setSaid] = useState<{ text: string; bad?: boolean; undo?: string } | undefined>();
  const inputId = useId();

  function run(
    action: () => Promise<{ ok: boolean; error?: string }>,
    done: string,
    after?: () => void,
    undo?: string,
  ) {
    start(async () => {
      const result = await action();
      if (result.ok) {
        after?.();
        setSaid({ text: done, ...(undo === undefined ? {} : { undo }) });
      } else {
        setSaid({ text: result.error ?? "That did not save.", bad: true });
      }
      router.refresh();
    });
  }

  return (
    <section
      className="flex flex-col gap-3"
      {...(titled ? { "aria-labelledby": `${inputId}-title` } : { "aria-label": "The board" })}
    >
      {titled ? (
        <h2 id={`${inputId}-title`} className="text-ink">
          The board
        </h2>
      ) : null}

      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          run(
            () => addOfficeNote({ body: draft }),
            "Put up",
            () => setDraft(""),
          );
        }}
      >
        <label htmlFor={inputId} className="text-density font-semibold text-ink">
          Write on the board
        </label>
        <textarea
          id={inputId}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          rows={2}
          maxLength={500}
          placeholder="Order more Lutalyse. Butch picks up the 20th."
          className="w-full rounded-density border-2 border-edge bg-panel p-3 text-density text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
        />
        <div>
          <Button
            type="submit"
            variant="primary"
            disabled={pending || draft.trim() === ""}
            why={draft.trim() === "" ? "Type the note first" : undefined}
          >
            Put it up
          </Button>
        </div>
      </form>

      {said === undefined ? null : (
        <p
          role="status"
          className={`flex flex-wrap items-center gap-3 text-density font-semibold ${
            said.bad === true ? "text-danger" : "text-calm"
          }`}
        >
          {said.text}
          {said.undo === undefined ? null : (
            <Button
              disabled={pending}
              onClick={() =>
                // crud-guard: allow-unconfirmed — writes a wiped note back
                run(() => wipeOfficeNote({ id: said.undo!, undo: true }), "Written back")
              }
            >
              Undo
            </Button>
          )}
        </p>
      )}

      <ReadState
        compact
        state={unavailable ? "failed" : "ready"}
        what="the board"
        retry={<TryAgain />}
        isEmpty={notes.length === 0}
        empty={<p className="text-density text-muted">Nothing on the board.</p>}
      >
        <ul className="flex flex-col gap-2">
          {notes.map((note) => (
            <li
              key={note.id}
              className="relative flex flex-col gap-1 overflow-hidden rounded-density border border-rule bg-panel py-3 pl-4 pr-3"
            >
              {note.pinned ? (
                <>
                  {/* A bar down the edge rather than a heavier outline: it marks
                      the note without making the card shout over the rest. */}
                  <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-action" />
                  <span className="text-xs font-semibold uppercase tracking-wide text-action">
                    Pinned
                  </span>
                </>
              ) : null}
              <p className="whitespace-pre-line text-lg leading-snug text-ink">{note.body}</p>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <span className="text-sm text-muted">
                  {note.byName === undefined ? "" : `${note.byName} · `}
                  {when(note.createdAt, timeZone)}
                </span>
                <span className="flex flex-wrap items-center gap-4">
                  <Button
                    variant="ghost"
                    disabled={pending}
                    aria-pressed={note.pinned}
                    onClick={() =>
                      run(
                        () => pinOfficeNote({ id: note.id, pinned: !note.pinned }),
                        note.pinned ? "Unpinned" : "Pinned to the top",
                      )
                    }
                  >
                    {note.pinned ? "Unpin" : "Pin"}
                  </Button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      // crud-guard: allow-unconfirmed — a wipe is a tombstone with Undo right after
                      run(() => wipeOfficeNote({ id: note.id }), "Wiped", undefined, note.id)
                    }
                    className="inline-flex min-h-target items-center px-2 font-semibold text-danger underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action disabled:opacity-50"
                  >
                    Wipe
                  </button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      </ReadState>
    </section>
  );
}
