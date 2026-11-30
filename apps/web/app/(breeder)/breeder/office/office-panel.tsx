"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { OfficeBoard } from "@/app/_components/office-board";
import { OfficeGroups } from "./office-groups";
import { OfficeHay } from "./office-hay";
import { OfficeTank } from "./office-tank";
import type { OfficeNote, OfficeView } from "@/lib/office-store";

/**
 * The office half of the office screen: the board, the tank, and who is
 * coming and going. Refreshes once a minute so a tablet left on the wall
 * shows today, not this morning.
 */

function day(date: Date): string {
  return new Date(date).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function OfficePanel({
  office,
  officeUnavailable,
  notes,
  notesUnavailable,
}: {
  readonly office: OfficeView;
  readonly officeUnavailable: boolean;
  readonly notes: readonly OfficeNote[];
  readonly notesUnavailable: boolean;
}) {
  const router = useRouter();
  const [today, setToday] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      // Not while somebody is typing on the board.
      if (document.activeElement?.tagName === "TEXTAREA") return;
      setToday(new Date());
      router.refresh();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [router]);

  return (
    <div className="flex min-w-0 flex-col gap-8">
      <p className="font-heading text-2xl font-semibold text-ink">
        {today.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
      </p>

      <OfficeBoard notes={notes} unavailable={notesUnavailable} />

      {officeUnavailable ? null : <OfficeGroups groups={office.groups} />}

      <OfficeTank tank={office.tank} straws={office.straws} unavailable={officeUnavailable} />

      <section className="flex flex-col gap-3" aria-labelledby="office-moves">
        <h2 id="office-moves" className="text-ink">
          Coming and going
        </h2>
        {officeUnavailable ? null : office.movements.length === 0 ? (
          <p className="text-density text-muted">Nobody due in or out in the next two weeks.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {office.movements.map((move) => (
              <li
                key={move.id}
                className="flex flex-wrap items-baseline justify-between gap-2 rounded-density border-2 border-rule bg-panel p-density"
              >
                <span className="text-density text-ink">
                  <span className="font-semibold">{move.owner}</span>{" "}
                  {move.kind === "arriving" ? "drops off" : "picks up"}
                  {move.head > 0 ? `, ${move.head} head` : ""}
                </span>
                <span className="text-density font-semibold tabular-nums text-ink">
                  {day(move.on)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {officeUnavailable ? null : <OfficeHay hay={office.hay} />}
    </div>
  );
}
