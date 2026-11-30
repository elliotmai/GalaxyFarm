import Link from "next/link";

import { Callout, EmptyState, Section } from "@galaxy-farm/ui";

import { formatDay, portalPage } from "@/app/(account)/account/_components/portal";
import type { CustomerAnimal } from "@/lib/account-store";

export const metadata = { title: "My Animals" };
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
            className="flex min-h-target flex-wrap items-baseline justify-between gap-2 px-density py-3 hover:bg-canvas"
          >
            <span className="font-heading text-xl font-semibold tabular-nums text-ink">
              {animal.tag}
            </span>
            <span className="text-sm text-muted">{summary(animal, timeZone)}</span>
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

  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-ink">
          {view.name === undefined ? "My animals" : `${view.name}'s animals`}
        </h1>
        <p className="text-density text-muted">
          Every animal of yours the farm has looked after. Tap one for its full record.
        </p>
      </header>

      {unavailable ? (
        <Callout tone="danger" title="Could not load your animals">
          The farm&apos;s records did not answer. Try again in a minute.
        </Callout>
      ) : view.state === "pending" ? (
        <Callout tone="action" title="The farm is setting up your account">
          Your animals show up here once they have matched your account to your cattle.
        </Callout>
      ) : view.animals.length === 0 ? (
        <EmptyState
          title="No animals yet"
          detail="Your cattle show up here once they are dropped off."
        />
      ) : (
        <>
          <Section title={`Here now (${here.length})`}>
            {here.length === 0 ? (
              <p className="text-density text-muted">None of your cattle are here right now.</p>
            ) : (
              <AnimalList animals={here} timeZone={view.timeZone} />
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
