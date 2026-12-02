import Link from "next/link";

import { Callout, EmptyState, Section, buttonClass } from "@galaxy-farm/ui";

import { EarTag } from "@/app/_components/ear-tag";
import { formatDay, portalPage } from "@/app/(account)/account/_components/portal";
import type { CustomerAnimal } from "@/lib/account-store";
import type { OwnerCow } from "@/lib/owner-cattle-store";

export const metadata = { title: "My Cattle" };
export const dynamic = "force-dynamic";

/** Every animal of theirs the farm has had, here now first. */
function summary(animal: CustomerAnimal, timeZone: string): string {
  if (animal.bred !== undefined) {
    const on = formatDay(animal.bred.at, timeZone);
    if (animal.bred.checked === "bred") return `Bred ${on}, confirmed by preg check`;
    if (animal.bred.checked === "recheck") return `Bred ${on}, to be checked again`;
    return `Bred ${on}`;
  }
  const opened = animal.history.find((entry) => entry.kind === "bred" && entry.checked === "open");
  // Whichever happened last: a cow open in March and calved in January is
  // a cow that calved.
  if (opened !== undefined && (animal.lastCalved === undefined || opened.at > animal.lastCalved)) {
    return `Came back open (${formatDay(opened.at, timeZone)} breeding)`;
  }
  if (animal.lastCalved !== undefined) return `Calved ${formatDay(animal.lastCalved, timeZone)}`;
  return animal.groups[0] ?? "Nothing recorded yet";
}

function AnimalList({
  animals,
  timeZone,
}: {
  readonly animals: readonly CustomerAnimal[];
  readonly timeZone: string;
}) {
  return (
    <ul className="flex flex-col divide-y divide-rule rounded-density border border-rule bg-panel">
      {animals.map((animal) => (
        <li key={animal.id}>
          <Link
            href={`/account/animals/${animal.id}`}
            className="flex min-h-target items-center gap-3 px-density py-3 hover:bg-canvas"
          >
            <span className="flex shrink-0 overflow-hidden rounded-density border-2 border-edge">
              <EarTag animal={animal.face} />
            </span>
            <span className="flex flex-col">
              <span className="text-density text-ink">{summary(animal, timeZone)}</span>
              {animal.calfAtSide === undefined ? null : (
                <span className="text-sm text-muted">Calf at side: {animal.calfAtSide}</span>
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function listedLine(cow: OwnerCow): string {
  const look = [cow.color, cow.breed].filter(Boolean).join(" ");
  const born = cow.born === undefined ? undefined : `born ${new Date(cow.born).getUTCFullYear()}`;
  const calf =
    cow.calf === undefined
      ? undefined
      : `calf ${cow.calf.tag === "No tag" ? (cow.calf.color ?? "at side") : cow.calf.tag}`;
  return [look || undefined, cow.identification, born, calf].filter(Boolean).join(" · ");
}

/** The cows they have listed and the farm has not had yet: still theirs to change. */
function ListedCows({ cows }: { readonly cows: readonly OwnerCow[] }) {
  return (
    <ul className="flex flex-col divide-y divide-rule rounded-density border border-rule bg-panel">
      {cows.map((cow) => (
        <li key={cow.id}>
          <Link
            href={`/account/animals/${cow.id}/edit`}
            className="flex min-h-target flex-wrap items-baseline justify-between gap-2 px-density py-3 hover:bg-canvas"
          >
            <span className="font-heading text-xl font-semibold tabular-nums text-ink">
              {cow.tag === "No tag" ? "No tag" : cow.tag}
            </span>
            <span className="text-sm text-muted">{listedLine(cow) || "Tap to add details"}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default async function AccountAnimalsPage() {
  const { view, unavailable } = await portalPage("/account/animals");
  const here = view.animals.filter((animal) => animal.here);
  const home = view.animals.filter((animal) => !animal.here);
  const listed = view.cows.filter((cow) => cow.editable);

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-ink">My cattle</h1>
          <p className="text-density text-muted">
            List each cow you&apos;re bringing, with the calf at her side. The farm sees what you
            add.
          </p>
        </div>
        {view.state === "linked" ? (
          <Link href="/account/animals/new" className={buttonClass("primary")}>
            Add a cow
          </Link>
        ) : null}
      </header>

      {unavailable ? (
        <Callout tone="danger" title="Could not load your cattle">
          The farm&apos;s records did not answer. Try again in a minute.
        </Callout>
      ) : view.state !== "linked" ? (
        <Callout tone="neutral" title="Customer accounts only">
          Sign in with a customer account to list your cattle.
        </Callout>
      ) : (
        <>
          {here.length === 0 ? null : (
            <Section title={`Here now (${here.length})`}>
              <AnimalList animals={here} timeZone={view.timeZone} />
            </Section>
          )}
          <Section
            title={`Not at the farm yet (${listed.length})`}
            description="Yours to change until they arrive."
          >
            {listed.length === 0 && view.animals.length > 0 ? (
              <p className="text-density text-muted">
                None listed. Add a cow before you bring more.
              </p>
            ) : listed.length === 0 ? (
              <EmptyState
                title="No cows listed"
                detail="Add each cow you plan to bring. Color is enough to start."
                action={
                  <Link href="/account/animals/new" className={buttonClass("secondary")}>
                    Add a cow
                  </Link>
                }
              />
            ) : (
              <ListedCows cows={listed} />
            )}
          </Section>
          {home.length === 0 ? null : (
            <Section title={`Gone home (${home.length})`}>
              <AnimalList animals={home} timeZone={view.timeZone} />
            </Section>
          )}
        </>
      )}
    </>
  );
}
