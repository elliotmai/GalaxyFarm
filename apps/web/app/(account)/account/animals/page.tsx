import Link from "next/link";

import { AnimalRow, Callout, EmptyState, Section, StatusChip, buttonClass } from "@galaxy-farm/ui";

import { formatDay, portalPage } from "@/app/(account)/account/_components/portal";
import type { CustomerAnimal, CustomerCalf } from "@/lib/account-store";
import type { OwnerCow } from "@/lib/owner-cattle-store";

export const metadata = { title: "My Cattle" };
export const dynamic = "force-dynamic";

/** What the farm has recorded about her: the one line under her name. */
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
  // Nothing recorded yet is said by leaving the line out, not by a sentence in it.
  return animal.groups[0] ?? "";
}

/** The chip an animal here earns, when there is a breeding to show. */
function breedingChip(animal: CustomerAnimal) {
  if (animal.bred === undefined) return undefined;
  return animal.bred.checked === "bred" ? (
    <StatusChip kind="done" label="Bred, confirmed" />
  ) : (
    <StatusChip kind="info" label="Bred" />
  );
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
      {animals.map((animal) => {
        // Her name as they give it; the tag stays on her face and in the line under.
        const name = animal.face.name ?? animal.tag;
        const tag = animal.face.tagNumber;
        return (
          <li key={animal.id}>
            <Link
              href={`/account/animals/${animal.id}`}
              className="flex min-h-[4.5rem] items-center px-density py-3 hover:bg-canvas"
            >
              <AnimalRow
                face={{
                  name,
                  tag: tag === undefined ? undefined : { number: tag, color: animal.face.tagColor },
                  size: "md",
                }}
                title={name}
                sub={[
                  tag !== undefined && name !== tag ? `Tag ${tag}` : undefined,
                  summary(animal, timeZone) || undefined,
                  animal.calfAtSide === undefined ? undefined : `Calf: ${animal.calfAtSide}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                chip={breedingChip(animal)}
              />
            </Link>
          </li>
        );
      })}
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

const CALF_STATUS: Record<CustomerCalf["status"], string> = {
  with_dam: "Here with her",
  here: "Here",
  home: "At home",
};

/**
 * Calves they own, each with the cow it is with, its birth date and where it is.
 * Every calf is a link to its edit page: the name, tag, color and marks are theirs
 * to change; the birth date and dam are the farm's record.
 */
function CalfList({
  calves,
  timeZone,
}: {
  readonly calves: readonly CustomerCalf[];
  readonly timeZone: string;
}) {
  return (
    <ul className="flex flex-col divide-y divide-rule rounded-density border border-rule bg-panel">
      {calves.map((calf) => (
        <li key={calf.id}>
          <Link
            href={`/account/animals/${calf.id}/edit`}
            className="flex min-h-[4.5rem] items-center px-density py-3 hover:bg-canvas"
          >
            <AnimalRow
              face={{
                name: calf.name,
                coat: calf.color,
                tag: calf.tag === undefined ? undefined : { number: calf.tag },
                size: "md",
              }}
              title={calf.name}
              sub={[
                calf.dam === undefined ? undefined : `Calf of ${calf.dam}`,
                calf.bornOn === undefined ? undefined : `born ${formatDay(calf.bornOn, timeZone)}`,
              ]
                .filter(Boolean)
                .join(" · ")}
              chip={
                calf.status === "home" ? (
                  <StatusChip kind="info" label={CALF_STATUS[calf.status]} />
                ) : (
                  <StatusChip kind="done" label={CALF_STATUS[calf.status]} />
                )
              }
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The cows they have listed and the farm has not had yet: still theirs to change. */
function ListedCows({ cows }: { readonly cows: readonly OwnerCow[] }) {
  return (
    <ul className="flex flex-col divide-y divide-rule rounded-density border border-rule bg-panel">
      {cows.map((cow) => {
        const name = cow.name ?? (cow.tag === "No tag" ? "Cow" : cow.tag);
        return (
          <li key={cow.id}>
            <Link
              href={`/account/animals/${cow.id}/edit`}
              className="flex min-h-[4.5rem] items-center px-density py-3 hover:bg-canvas"
            >
              <AnimalRow
                face={{
                  name,
                  coat: cow.color,
                  tag: cow.tag === "No tag" ? undefined : { number: cow.tag },
                  size: "md",
                }}
                title={name}
                sub={listedLine(cow) || "Tap to add details"}
                chip={<StatusChip kind="due" label="Not here yet" />}
              />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Two views, one page: the cows here now, or the ones that have gone home. Links, so it works without script. */
function ViewSwitch({ current }: { readonly current: "here" | "home" }) {
  const options = [
    { key: "here", href: "/account/animals", label: "Here" },
    { key: "home", href: "/account/animals?view=home", label: "At home" },
  ] as const;
  return (
    <nav aria-label="Which cattle" className="flex gap-2">
      {options.map((option) => {
        const on = option.key === current;
        return (
          <Link
            key={option.key}
            href={option.href}
            // "true", not "page": the page is already "My cattle" in the account
            // nav, and this is a view within it, so the page has one current marker.
            aria-current={on ? "true" : undefined}
            className={[
              "inline-flex min-h-target items-center rounded-full border px-4 text-sm font-semibold",
              on
                ? "border-action bg-action text-action-ink"
                : "border-rule bg-panel text-ink hover:border-action",
            ].join(" ")}
          >
            {option.label}
          </Link>
        );
      })}
    </nav>
  );
}

export default async function AccountAnimalsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const current = params["view"] === "home" ? "home" : "here";
  const { view, unavailable } = await portalPage("/account/animals");
  const here = view.animals.filter((animal) => animal.here);
  const home = view.animals.filter((animal) => !animal.here);
  const listed = view.cows.filter((cow) => cow.editable);
  const calvesHere = view.calves.filter((calf) => calf.status !== "home");
  const calvesHome = view.calves.filter((calf) => calf.status === "home");

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-ink">My cattle</h1>
          <p className="text-density text-muted">
            Each cow you bring, with the calf at her side. The farm sees what you add.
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
          <ViewSwitch current={current} />

          {current === "here" ? (
            <>
              <Section title={`Here now (${here.length})`}>
                {here.length === 0 ? (
                  <EmptyState
                    title="None here right now"
                    detail="Cows show here once they are dropped off at the farm."
                  />
                ) : (
                  <AnimalList animals={here} timeZone={view.timeZone} />
                )}
              </Section>
              {calvesHere.length === 0 ? null : (
                <Section title={`Calves here (${calvesHere.length})`}>
                  <CalfList calves={calvesHere} timeZone={view.timeZone} />
                </Section>
              )}
              {listed.length === 0 ? null : (
                <Section
                  title={`Listed, not here yet (${listed.length})`}
                  description="Yours to change until they arrive."
                >
                  <ListedCows cows={listed} />
                </Section>
              )}
              {listed.length === 0 && view.animals.length === 0 ? (
                <EmptyState
                  title="No cows listed"
                  detail="Add each cow you plan to bring. Color is enough to start."
                  action={
                    <Link href="/account/animals/new" className={buttonClass("secondary")}>
                      Add a cow
                    </Link>
                  }
                />
              ) : null}
            </>
          ) : (
            <>
              <Section title={`At home (${home.length})`}>
                {home.length === 0 ? (
                  <EmptyState
                    title="No cows have gone home yet"
                    detail="Once a cow goes home, her record stays here."
                  />
                ) : (
                  <AnimalList animals={home} timeZone={view.timeZone} />
                )}
              </Section>
              {calvesHome.length === 0 ? null : (
                <Section title={`Calves at home (${calvesHome.length})`}>
                  <CalfList calves={calvesHome} timeZone={view.timeZone} />
                </Section>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
