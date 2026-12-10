import { notFound } from "next/navigation";

import { Callout, DetailList, EmptyState, Section, StatusChip } from "@galaxy-farm/ui";

import { EarTag, tagWords } from "@/app/_components/ear-tag";
import {
  formatDay,
  historyLine,
  portalPage,
  pregLine,
} from "@/app/(account)/account/_components/portal";

export const metadata = { title: "Animal" };
export const dynamic = "force-dynamic";

/**
 * One of their animals, in full: where she stands, the groups she has been
 * in, and everything recorded for her, newest first. Only their own: an id
 * that is not theirs is a page that does not exist.
 */
export default async function AccountAnimalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { view, unavailable } = await portalPage(`/account/animals/${id}`);
  if (unavailable) {
    return (
      <Callout tone="danger" title="Could not load this animal">
        The farm&apos;s records did not answer. Try again in a minute.
      </Callout>
    );
  }
  const animal = view.animals.find((candidate) => candidate.id === id);
  if (animal === undefined) notFound();
  const { timeZone } = view;

  const standing =
    animal.bred === undefined
      ? "Not bred"
      : animal.bred.checked === "bred"
        ? `Bred ${formatDay(animal.bred.at, timeZone)}, confirmed`
        : animal.bred.checked === "recheck"
          ? `Bred ${formatDay(animal.bred.at, timeZone)}, to be checked again`
          : `Bred ${formatDay(animal.bred.at, timeZone)}, not checked yet`;

  return (
    <>
      <header className="flex items-center gap-4">
        <span className="flex shrink-0 overflow-hidden rounded-density border-2 border-edge">
          <EarTag animal={animal.face} size="lg" />
        </span>
        <span className="flex min-w-0 flex-col gap-1">
          {/* Her name as they give it; her tag is the line under it. */}
          <h1 className="truncate text-ink">{animal.face.name ?? tagWords(animal.face)}</h1>
          <span className="flex flex-wrap items-center gap-2 text-density text-muted">
            {animal.face.name === undefined || animal.face.tagNumber === undefined ? null : (
              <span className="tabular-nums">Tag {tagWords(animal.face)}</span>
            )}
            {animal.here ? (
              <StatusChip kind="info" label="Here now" />
            ) : (
              <StatusChip kind="neutral" label="Gone home" />
            )}
          </span>
        </span>
      </header>

      <DetailList
        items={[
          { label: "Breeding", value: standing },
          {
            label: "Last calved",
            value:
              animal.lastCalved === undefined
                ? "Not recorded here"
                : formatDay(animal.lastCalved, timeZone),
          },
          {
            label: "Breeding groups",
            value: animal.groups.length === 0 ? "None yet" : animal.groups.join(", "),
          },
          ...(animal.notes === undefined || animal.notes === ""
            ? []
            : [{ label: "Notes", value: animal.notes, wide: true }]),
        ]}
      />

      <Section title="Record" description="CIDRs, Lutalyse, breedings, preg checks and calvings.">
        {animal.history.length === 0 ? (
          <EmptyState title="Nothing recorded yet" detail="Each step shows here as it is done." />
        ) : (
          <ol className="flex flex-col divide-y divide-rule">
            {animal.history.map((entry, index) => {
              const preg = entry.kind === "bred" ? pregLine(entry) : undefined;
              const group = entry.kind === "calved" ? undefined : entry.group;
              return (
                <li
                  key={index}
                  className="flex flex-wrap items-baseline justify-between gap-2 py-2"
                >
                  <span className="flex flex-col">
                    <span className="text-density text-ink">{historyLine(entry)}</span>
                    {group === undefined && preg === undefined ? null : (
                      <span className="text-sm text-muted">
                        {[
                          group,
                          preg === undefined
                            ? undefined
                            : entry.kind === "bred" && entry.checkedOn !== undefined
                              ? `${preg} (${formatDay(entry.checkedOn, timeZone)})`
                              : preg,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    )}
                  </span>
                  <span className="text-sm tabular-nums text-muted">
                    {formatDay(entry.at, timeZone)}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </Section>
    </>
  );
}
