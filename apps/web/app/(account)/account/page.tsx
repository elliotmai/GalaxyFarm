import Link from "next/link";
import { Suspense } from "react";

import {
  AnimalRow,
  Callout,
  Card,
  EmptyState,
  Section,
  StatusChip,
  buttonClass,
  type StatusKind,
} from "@galaxy-farm/ui";

import { formatDay, formatShort, portalPage } from "@/app/(account)/account/_components/portal";
import { ShowCalvesLink, WaitingForYou } from "@/app/(account)/account/_components/waiting-for-you";
import { SireForm } from "@/app/(account)/account/_components/sire-form";
import type { CustomerAnimal, CustomerGroup, CustomerView } from "@/lib/account-store";
import { SERVICE_LABELS, STATUS_LABELS, type ServiceRequest } from "@/lib/service-requests";

export const metadata = { title: "Home" };
export const dynamic = "force-dynamic";

const LINK = "font-semibold text-action underline-offset-4 hover:underline";

/** The next thing the farm does for their cows: the first step not yet done, soonest group first. */
function nextStep(
  groups: readonly CustomerGroup[],
  now: Date,
):
  | {
      readonly group: CustomerGroup;
      readonly label: string;
      readonly from: Date;
      readonly to?: Date | undefined;
    }
  | undefined {
  for (const group of groups) {
    for (const item of group.schedule) {
      const ends = item.to ?? item.from;
      if (item.done === true) continue;
      if (item.done === undefined && ends.getTime() < now.getTime()) continue;
      return { group, label: item.label, from: item.from, to: item.to };
    }
  }
  return undefined;
}

/** A request's place on the farm's way: one chip, the word first. */
const REQUEST_KIND: Readonly<Record<ServiceRequest["status"], StatusKind>> = {
  requested: "due",
  contacted: "info",
  approved: "done",
  declined: "withheld",
  withdrawn: "neutral",
};

/** The one chip an animal earns on this page, if any. */
function animalChip(animal: CustomerAnimal) {
  if (animal.bred !== undefined) {
    return animal.bred.checked === "bred" ? (
      <StatusChip kind="done" label="Bred, confirmed" />
    ) : (
      <StatusChip kind="info" label="Bred" />
    );
  }
  return undefined;
}

/** Her name as she is known to them: the name they gave, else her tag. */
function ownName(animal: CustomerAnimal): string {
  return animal.face.name ?? animal.tag;
}

function NextForCows({
  view,
  listed,
  now,
}: {
  readonly view: CustomerView;
  readonly listed: number;
  readonly now: Date;
}) {
  const { timeZone } = view;
  const step = nextStep(view.groups, now);
  const asked = view.requests.find((request) => request.status === "requested");
  const talked = view.requests.find((request) => request.status === "contacted");

  let title: string;
  let detail: string;
  let action: { href: string; label: string };
  if (listed === 0 && view.animals.length === 0) {
    title = "Add the cows you plan to bring";
    detail = "Color is enough to start. The farm sees each one you add.";
    action = { href: "/account/animals/new", label: "Add a cow" };
  } else if (step !== undefined) {
    title = step.label;
    detail = `${step.group.name}, ${formatShort(step.from, timeZone)}${
      step.to === undefined ? "" : ` to ${formatShort(step.to, timeZone)}`
    }`;
    action = { href: "/account/requests/new", label: "Ask the farm" };
  } else if (talked !== undefined) {
    title = "The farm got in touch";
    detail = `About ${SERVICE_LABELS[talked.kind].toLowerCase()}, ${talked.headCount} head${
      view.contactedOn === undefined ? "" : `, on ${formatDay(view.contactedOn, timeZone)}`
    }. They will set up your group from here.`;
    action = { href: "/account/animals", label: "Check your cattle" };
  } else if (asked !== undefined) {
    title = "Waiting for the farm to call";
    detail = "They call or text before any cows go into a group, usually within a day.";
    action = { href: "/account/animals", label: "Check your cattle" };
  } else {
    title = "Nothing needs you right now";
    detail = "When the farm sets a date for your cows, it shows here.";
    action = { href: "/account/requests/new", label: "Ask for something" };
  }

  return (
    <Card weight="action" aria-labelledby="next-for-cows" className="flex flex-col gap-3">
      <p id="next-for-cows" className="text-sm font-semibold">
        Next for your cows
      </p>
      <p className="font-heading text-2xl font-semibold leading-tight">{title}</p>
      <p className="text-density">{detail}</p>
      <div>
        <Link href={action.href} className={buttonClass("secondary")}>
          {action.label}
        </Link>
      </div>
    </Card>
  );
}

/** Pick-up is shown as a plain record row, not a card: it is a date, not a job. */
function PickupRow({
  groups,
  timeZone,
}: {
  readonly groups: readonly CustomerGroup[];
  readonly timeZone: string;
}) {
  const next = groups.find(
    (group) => group.pickUpOn !== undefined && group.pickedUpOn === undefined,
  );
  return (
    <div className="flex min-h-target flex-wrap items-center justify-between gap-2 border-y border-rule py-3">
      <div className="flex flex-col">
        <span className="text-sm text-muted">Pickup</span>
        <span className="text-density font-semibold text-ink">
          {next?.pickUpOn === undefined
            ? "Not set yet"
            : `About ${formatDay(next.pickUpOn, timeZone)}`}
        </span>
      </div>
      <Link
        href="/account/requests/new"
        className={LINK + " inline-flex min-h-target items-center"}
      >
        Ask about pickup
      </Link>
    </div>
  );
}

export default async function AccountHomePage() {
  const { actor, view, unavailable } = await portalPage("/account");
  const { timeZone } = view;
  const now = new Date();
  const here = view.animals.filter((animal) => animal.here);
  const listed = view.cows.filter((cow) => cow.editable);
  const greeting = view.name ?? view.accountName;

  return (
    <>
      {/* Continues the iron band of the header above, so a customer lands on
          the farm's own colors with their name on them. */}
      <header
        data-theme="flying-iron"
        className="-mx-4 -mt-8 flex flex-col gap-1 bg-panel px-4 pb-7 pt-6 sm:-mx-6 sm:px-6"
      >
        <span aria-hidden className="mb-1 block h-1 w-9 rounded-full bg-action" />
        <h1 className="text-ink">
          {greeting === undefined ? "Your cattle" : `Hello, ${greeting}`}
        </h1>
        {view.state === "linked" ? (
          <p className="text-density text-muted">
            {here.length === 0
              ? "None of your cattle are here right now."
              : `${here.length} ${here.length === 1 ? "cow" : "cows"} with us now.`}
          </p>
        ) : null}
      </header>

      {unavailable ? (
        <Callout tone="danger" title="Could not load your page">
          The farm&apos;s records did not answer. Try again in a minute.
        </Callout>
      ) : null}

      {view.state === "pending" ? (
        <Callout tone="action" title="The farm is setting up your account">
          They will match your account to your cattle, usually within a day. Once they have, your
          cattle and their breeding show up here, and you can send requests.
        </Callout>
      ) : null}

      {view.state === "none" && !unavailable ? (
        <Callout tone="neutral" title="This is the customer portal">
          Customers see their own cattle here. Sign in with a customer account to see it with cattle
          in it.
        </Callout>
      ) : null}

      {view.state === "linked" ? (
        <>
          <Suspense fallback={null}>
            <WaitingForYou actor={actor} />
          </Suspense>
          <NextForCows view={view} listed={listed.length} now={now} />
          <Suspense fallback={null}>
            <ShowCalvesLink actor={actor} />
          </Suspense>
          {view.groups.length === 0 ? null : <PickupRow groups={view.groups} timeZone={timeZone} />}

          <Section
            title="With us now"
            actions={
              <Link
                href="/account/animals"
                className={LINK + " inline-flex min-h-target items-center"}
              >
                All your cattle
              </Link>
            }
          >
            {here.length === 0 ? (
              <EmptyState
                title="None here right now"
                detail="Your cattle show up here once they are dropped off."
              />
            ) : (
              <ul className="flex flex-col divide-y divide-rule rounded-density border border-rule bg-panel">
                {here.map((animal) => (
                  <li key={animal.id}>
                    <Link
                      href={`/account/animals/${animal.id}`}
                      className="flex min-h-[4.5rem] items-center px-density py-3 hover:bg-canvas"
                    >
                      <AnimalRow
                        face={{
                          name: ownName(animal),
                          tag:
                            animal.face.tagNumber === undefined
                              ? undefined
                              : { number: animal.face.tagNumber, color: animal.face.tagColor },
                          size: "md",
                        }}
                        title={ownName(animal)}
                        sub={
                          animal.calfAtSide === undefined
                            ? animal.face.tagNumber
                            : `Calf at side: ${animal.calfAtSide}`
                        }
                        chip={animalChip(animal)}
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {view.groups.length === 0 ? null : (
            <Section title="Coming up" description="The breeding program for your cattle here.">
              <div className="flex flex-col gap-4">
                {view.groups.map((group) => (
                  <article
                    key={group.id}
                    className="flex flex-col gap-3 rounded-density border border-rule bg-panel p-density"
                  >
                    <header className="flex flex-col gap-1">
                      <h3 className="font-heading text-xl font-semibold text-ink">{group.name}</h3>
                      <p className="text-sm text-muted">
                        {group.service}
                        {group.site === undefined ? null : ` · at ${group.site}`}
                        {group.breedingOn === undefined
                          ? ` · Drop off ${formatDay(group.droppedOffOn, timeZone)}`
                          : null}
                        {group.pickUpOn === undefined
                          ? null
                          : ` · Pick up around ${formatDay(group.pickUpOn, timeZone)}`}
                      </p>
                    </header>
                    {group.cows.length === 0 ? (
                      group.faces.length === 0 ? (
                        <p className="text-sm text-muted">Your cattle will be added at drop-off.</p>
                      ) : (
                        <ul className="flex flex-wrap gap-2" aria-label="Your cattle in this group">
                          {group.faces.map((face) => (
                            <li key={face.id}>
                              <AnimalRow
                                face={{
                                  name: face.name ?? face.tagNumber ?? "Cow",
                                  tag:
                                    face.tagNumber === undefined
                                      ? undefined
                                      : { number: face.tagNumber, color: face.tagColor },
                                  size: "sm",
                                }}
                                title={face.name ?? face.tagNumber ?? "Cow"}
                              />
                            </li>
                          ))}
                        </ul>
                      )
                    ) : (
                      <div className="flex flex-col gap-2">
                        {group.cows.map((plan) => (
                          <SireForm key={`${plan.dropOffId}:${plan.animalId}`} plan={plan} />
                        ))}
                      </div>
                    )}
                    <ol className="flex flex-col divide-y divide-rule">
                      {group.schedule.map((item) => {
                        // A step is done only when its log says so, never by its day alone.
                        const done = item.done ?? (item.to ?? item.from).getTime() < now.getTime();
                        return (
                          <li
                            key={item.label}
                            className="flex flex-wrap items-baseline justify-between gap-2 py-2"
                          >
                            <span
                              className={done ? "text-density text-muted" : "text-density text-ink"}
                            >
                              {item.label}
                            </span>
                            <span className="text-sm tabular-nums text-muted">
                              {formatShort(item.from, timeZone)}
                              {item.to === undefined
                                ? null
                                : ` to ${formatShort(item.to, timeZone)}`}
                              {done ? " · done" : null}
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  </article>
                ))}
              </div>
            </Section>
          )}

          <Section
            title="Your requests"
            actions={
              <Link href="/account/requests/new" className={buttonClass("secondary")}>
                Ask for something
              </Link>
            }
          >
            {view.requests.length === 0 ? (
              <EmptyState
                title="No requests yet"
                detail="Ask for breeding, boarding or anything else, and the farm's answer shows here."
              />
            ) : (
              <ul className="flex flex-col divide-y divide-rule">
                {view.requests.slice(0, 4).map((request) => (
                  <li
                    key={request.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <span className="text-density text-ink">
                      {SERVICE_LABELS[request.kind]}, about {request.headCount} head
                    </span>
                    <StatusChip
                      kind={REQUEST_KIND[request.status]}
                      label={STATUS_LABELS[request.status]}
                    />
                  </li>
                ))}
              </ul>
            )}
            {view.requests.length > 0 ? (
              <Link
                href="/account/requests"
                className={`${LINK} mt-2 inline-flex min-h-target items-center`}
              >
                All requests
              </Link>
            ) : null}
          </Section>
        </>
      ) : null}
    </>
  );
}
