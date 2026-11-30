import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";
import { STEP_LABELS } from "@galaxy-farm/module-cattle";
import { EmptyState } from "@galaxy-farm/ui";

import { customerView, type HistoryEntry } from "@/lib/account-store";
import { currentActor } from "@/lib/auth";
import { withDeadline } from "@/lib/deadline";

/**
 * A customer's animals and what has happened to each: breedings (with the
 * preg check when there is one), CIDRs and Lutalyse, and calvings, newest first. Read on
 * the server for this account only.
 */

function day(date: Date): string {
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function line(entry: HistoryEntry): string {
  switch (entry.kind) {
    case "bred":
      return [
        `Bred (${entry.method})`,
        entry.group,
        entry.checked === "bred"
          ? "confirmed bred"
          : entry.checked === "open"
            ? "came back open"
            : undefined,
      ]
        .filter(Boolean)
        .join(" · ");
    case "step":
      return STEP_LABELS[entry.step];
    case "calved":
      return "Calved";
  }
}

export async function MyAnimals() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/account");

  let unavailable = false;
  const view = can(actor, "records.read.own", new Date())
    ? await withDeadline(customerView(actor), "your animals").catch((error: unknown) => {
        console.error("[account:animals]", error);
        unavailable = true;
        return { name: undefined, animals: [] };
      })
    : { animals: [] };

  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-ink">
          {view.name === undefined ? "My animals" : `${view.name}'s animals`}
        </h1>
        <p className="text-density text-muted">
          Everything recorded for your cattle while they are with us, newest first.
        </p>
      </header>

      {unavailable ? (
        <EmptyState
          title="Could not load your animals"
          detail="The farm's records did not answer. Try again in a minute."
        />
      ) : view.animals.length === 0 ? (
        <EmptyState
          title="No animals yet"
          detail="Your cattle show up here once they are dropped off."
        />
      ) : (
        <div className="flex flex-col gap-6">
          {view.animals.map((animal) => (
            <article
              key={animal.id}
              className="flex flex-col gap-3 rounded-density border border-rule bg-panel p-density"
            >
              <header className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-heading text-2xl font-semibold tabular-nums text-ink">
                  {animal.tag}
                </h2>
                <span className="text-sm text-muted">{animal.here ? "Here now" : "Gone home"}</span>
              </header>
              {animal.history.length === 0 ? (
                <p className="text-sm text-muted">Nothing recorded yet.</p>
              ) : (
                <ol className="flex flex-col divide-y divide-rule">
                  {animal.history.map((entry, index) => (
                    <li
                      key={index}
                      className="flex flex-wrap items-baseline justify-between gap-2 py-2"
                    >
                      <span className="text-density text-ink">{line(entry)}</span>
                      <span className="text-sm tabular-nums text-muted">{day(entry.at)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </article>
          ))}
        </div>
      )}
    </>
  );
}
