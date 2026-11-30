"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { Button } from "@galaxy-farm/ui";

import { addOfficeNote, pinOfficeNote, wipeOfficeNote } from "@/app/(breeder)/breeder/_actions";
import type { OfficeNote } from "@/lib/office-store";

/**
 * The office whiteboard: write a line, pin what has to stay up, wipe what is
 * done. A wipe can be undone straight after, the way a smudge on the real
 * board can be written back.
 */

function when(date: Date): string {
  return new Date(date).toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function OfficeBoard({
  notes,
  unavailable = false,
}: {
  readonly notes: readonly OfficeNote[];
  readonly unavailable?: boolean;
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
    <section className="flex flex-col gap-3" aria-labelledby={`${inputId}-title`}>
      <h2 id={`${inputId}-title`} className="text-ink">
        The board
      </h2>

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
          <Button type="submit" variant="primary" disabled={pending || draft.trim() === ""}>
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

      {unavailable ? (
        <p className="text-density text-danger">The board could not be read just now.</p>
      ) : notes.length === 0 ? (
        <p className="text-density text-muted">Nothing on the board.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {notes.map((note) => (
            <li
              key={note.id}
              className={`flex flex-col gap-2 rounded-density border-2 bg-panel p-density ${
                note.pinned ? "border-ink" : "border-rule"
              }`}
            >
              <p className="whitespace-pre-line text-xl leading-snug text-ink">{note.body}</p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-muted">
                  {note.pinned ? "Pinned · " : ""}
                  {note.byName === undefined ? "" : `${note.byName}, `}
                  {when(note.createdAt)}
                </span>
                <span className="flex flex-wrap items-center gap-2">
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
      )}
    </section>
  );
}
