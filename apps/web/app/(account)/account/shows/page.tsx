import {
  AnimalFace,
  Callout,
  DetailList,
  EmptyState,
  HalterSwatch,
  Section,
  faceOf,
} from "@galaxy-farm/ui";
import { formatMoney } from "@galaxy-farm/core";

import { formatDay, portalPage } from "@/app/(account)/account/_components/portal";
import { withDeadline } from "@/lib/deadline";
import { halterName, MILESTONE_LABELS } from "@/lib/glxy";
import { ownerShowCalves, type OwnerShowCalf, type OwnerShowView } from "@/lib/glxy-portal-store";

import { AddShowForm } from "./add-show-form";

export const metadata = { title: "Show calves" };
export const dynamic = "force-dynamic";

/**
 * The owner's show calves on the GLXY program (spec §5.7; Eli, 2026-12-01):
 * how she is coming along, the milestones she has reached, her shows and how
 * she did, photos, and the bill so far, feed and service by the day.
 */
export default async function AccountShowsPage() {
  const { actor, view: account } = await portalPage("/account/shows");
  const { timeZone } = account;
  let view: OwnerShowView = { linked: false, calves: [] };
  let unavailable = false;
  try {
    view = await withDeadline(ownerShowCalves(actor), "your show calves");
  } catch (error) {
    console.error("[account:shows]", error);
    unavailable = true;
  }

  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-ink">Show calves</h1>
        <p className="text-density text-muted">
          Halter breaking and show prep with GLXY. Eli writes how she is coming along.
        </p>
      </header>

      {unavailable ? (
        <Callout tone="danger" title="Could not load your show calves">
          The farm&apos;s records did not answer. Try again in a minute.
        </Callout>
      ) : view.calves.length === 0 ? (
        <EmptyState
          title="No show calves with us"
          detail="When a calf of yours is on the program, her progress, photos and bill show here."
        />
      ) : (
        view.calves.map((calf) => <Calf key={calf.id} calf={calf} timeZone={timeZone} />)
      )}
    </>
  );
}

function Calf({ calf, timeZone }: { readonly calf: OwnerShowCalf; readonly timeZone: string }) {
  const reached = calf.milestones.filter((entry) => entry.on !== undefined).length;
  const gone = calf.endedOn !== undefined;
  const sold = calf.soldFor !== undefined;

  return (
    <article
      aria-labelledby={`calf-${calf.id}`}
      className="flex flex-col gap-5 rounded-density border border-rule bg-panel p-density"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-3">
          <AnimalFace {...faceOf(calf.mark, calf.label)} size="md" />
          <span className="flex min-w-0 flex-col gap-1">
            <h2 id={`calf-${calf.id}`} className="text-ink">
              {calf.label}
            </h2>
            <span className="text-density text-muted">
              {calf.packages}
              {gone
                ? ` · ${sold ? "sold" : "went home"} ${formatDay(calf.endedOn as Date, timeZone)}`
                : ""}
            </span>
          </span>
        </span>
        <HalterSwatch
          color={calf.halterColor}
          name={halterName(calf.halterColor) ?? "Halter"}
          showName
        />
      </header>

      <DetailList
        items={[
          { label: "Came", value: formatDay(calf.startDate, timeZone) },
          {
            label: sold ? "Sold" : gone ? "Went home" : "Going home",
            value:
              calf.endedOn !== undefined
                ? formatDay(calf.endedOn, timeZone)
                : calf.estPickupDate === undefined
                  ? "Not set yet"
                  : formatDay(calf.estPickupDate, timeZone),
          },
          ...(calf.soldFor === undefined
            ? []
            : [{ label: "Sold for", value: formatMoney(calf.soldFor) }]),
          { label: "Days worked", value: String(calf.daysWorked) },
          { label: "Milestones", value: `${reached} of ${calf.milestones.length}` },
        ]}
      />

      <Section title="Milestones">
        <ul className="grid gap-1 sm:grid-cols-2">
          {calf.milestones.map((entry) => (
            <li key={entry.milestone} className="flex items-baseline justify-between gap-2 py-1">
              <span className={entry.on === undefined ? "text-muted" : "font-semibold text-ink"}>
                {MILESTONE_LABELS[entry.milestone]}
              </span>
              <span className="text-sm tabular-nums text-muted">
                {entry.on === undefined ? "Not yet" : formatDay(entry.on, timeZone)}
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="How she is coming along">
        {calf.notes.length === 0 ? (
          <p className="text-density text-muted">
            No notes yet. They show here as Eli writes them.
          </p>
        ) : (
          <ol className="flex flex-col divide-y divide-rule">
            {calf.notes.map((note) => (
              <li key={note.id} className="flex flex-col gap-0.5 py-2">
                <span className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-semibold text-ink">{note.activity}</span>
                  <span className="text-sm tabular-nums text-muted">
                    {formatDay(note.on, timeZone)}
                  </span>
                </span>
                {note.notes === undefined ? null : (
                  <span className="whitespace-pre-line text-density text-ink">{note.notes}</span>
                )}
                {note.milestones.length === 0 ? null : (
                  <span className="text-sm font-semibold text-calm">
                    {note.milestones.map((m) => MILESTONE_LABELS[m]).join(", ")}
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
      </Section>

      {calf.photos.length === 0 ? null : (
        <Section title="Photos">
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {calf.photos.map((photo) => (
              <li key={photo.id}>
                <a href={photo.url} target="_blank" rel="noreferrer" className="block">
                  <img
                    src={photo.url}
                    alt={photo.caption ?? `${calf.label}`}
                    loading="lazy"
                    className="aspect-square w-full rounded-density object-cover"
                  />
                </a>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Shows">
        {gone ? null : <AddShowForm enrollmentId={calf.id} calfName={calf.label} />}
        {calf.shows.length === 0 ? (
          <p className="text-density text-muted">
            {gone ? "No shows." : "No shows yet. Add one you have entered her in."}
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-rule">
            {calf.shows.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-wrap items-baseline justify-between gap-2 py-2"
              >
                <span className="flex flex-col">
                  <span className="font-semibold text-ink">{entry.name}</span>
                  {entry.showClass === undefined ? null : (
                    <span className="text-sm text-muted">{entry.showClass}</span>
                  )}
                  {entry.result === undefined && entry.placing === undefined ? null : (
                    <span className="text-density text-ink">
                      {[entry.result, entry.placing].filter(Boolean).join(" · ")}
                    </span>
                  )}
                  {entry.judgeRemarks === undefined ? null : (
                    <span className="text-density text-ink">The judge: {entry.judgeRemarks}</span>
                  )}
                  {entry.location === undefined ? null : (
                    <span className="text-sm text-muted">{entry.location}</span>
                  )}
                </span>
                <span className="text-sm tabular-nums text-muted">
                  {formatDay(entry.on, timeZone)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title={gone ? "Final bill" : "Bill so far"}
        description={`${calf.bill.days} ${calf.bill.days === 1 ? "day" : "days"}, the day she came ${
          gone ? "and the day she left " : ""
        }included. Billed by the day.`}
      >
        {calf.bill.unpriced ? (
          <p className="text-density text-muted">Eli will add the daily rates soon.</p>
        ) : (
          <dl className="flex max-w-md flex-col divide-y divide-rule text-density">
            <div className="flex justify-between py-1.5">
              <dt className="text-muted">
                Feed
                {calf.dailyFeedRate === undefined
                  ? ""
                  : ` · ${formatMoney(calf.dailyFeedRate)} a day`}
              </dt>
              <dd className="tabular-nums text-ink">{formatMoney(calf.bill.feed)}</dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-muted">
                Service
                {calf.dailyServiceRate === undefined
                  ? ""
                  : ` · ${formatMoney(calf.dailyServiceRate)} a day`}
              </dt>
              <dd className="tabular-nums text-ink">{formatMoney(calf.bill.service)}</dd>
            </div>
            <div className="flex justify-between py-1.5 font-semibold">
              <dt className="text-ink">Total</dt>
              <dd className="tabular-nums text-ink">{formatMoney(calf.bill.total)}</dd>
            </div>
          </dl>
        )}
      </Section>
    </article>
  );
}
