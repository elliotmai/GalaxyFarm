import Link from "next/link";

import { Callout, EmptyState, Pill, Section, buttonClass } from "@galaxy-farm/ui";

import { EarTag } from "@/app/_components/ear-tag";
import { formatDay, formatShort, portalPage } from "@/app/(account)/account/_components/portal";
import { SireForm } from "@/app/(account)/account/_components/sire-form";
import { SERVICE_LABELS, STATUS_LABELS } from "@/lib/service-requests";

export const metadata = { title: "Home" };
export const dynamic = "force-dynamic";

const LINK = "font-semibold text-action underline-offset-4 hover:underline";

/**
 * The owner's home page: what is happening with their cattle now. The group
 * they are in and its CIDR and Lutalyse dates, the cows here, and where their
 * requests stand.
 */
export default async function AccountHomePage() {
  const { view, unavailable } = await portalPage("/account");
  const { timeZone } = view;
  const now = new Date();
  const here = view.animals.filter((animal) => animal.here);
  const waiting = view.requests.filter(
    (request) => request.status === "requested" || request.status === "contacted",
  );
  const asked = view.requests.find((request) => request.status === "requested");
  const talked = view.requests.find((request) => request.status === "contacted");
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
              : `${here.length} head with us now.`}
          </p>
        ) : null}
      </header>

      {unavailable ? (
        <Callout tone="danger" title="Could not load your page">
          The farm&apos;s records did not answer. Try again in a minute.
        </Callout>
      ) : null}

      {view.state === "linked" && asked !== undefined && talked === undefined ? (
        <Callout tone="action" title="The farm will be in touch">
          They call or text before any cows go into a group, usually within a day.
          {listed.length === 0 && view.animals.length === 0
            ? " Meanwhile, add the cows you plan to bring."
            : null}
        </Callout>
      ) : null}

      {view.state === "linked" && talked !== undefined ? (
        <Callout tone="calm" title="The farm got in touch">
          {`About ${SERVICE_LABELS[talked.kind].toLowerCase()}, ${talked.headCount} head`}
          {view.contactedOn === undefined ? "" : `, on ${formatDay(view.contactedOn, timeZone)}`}.
          They will set it up from here.
        </Callout>
      ) : null}

      {view.state === "linked" && listed.length === 0 && view.animals.length === 0 ? (
        <Section title="Your cows">
          <EmptyState
            title="No cows listed yet"
            detail="Add each cow you plan to bring, with the calf at her side. Color is enough to start."
            action={
              <Link href="/account/animals/new" className={buttonClass("primary")}>
                Add a cow
              </Link>
            }
          />
        </Section>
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
          <Section title="Coming up" description="The breeding program for your cattle here.">
            {view.groups.length === 0 ? (
              <EmptyState
                title="Nothing scheduled"
                detail="When your cattle join a breeding group, its dates show here."
                action={
                  <Link href="/account/requests/new" className={buttonClass("secondary")}>
                    Ask about breeding
                  </Link>
                }
              />
            ) : (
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
                            <li
                              key={face.id}
                              className="flex overflow-hidden rounded-density border-2 border-edge"
                            >
                              <EarTag animal={face} />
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
            )}
          </Section>

          <Section
            title="With us now"
            actions={
              <Link href="/account/animals" className={LINK}>
                All your animals
              </Link>
            }
          >
            {here.length === 0 ? (
              <EmptyState
                title="None here right now"
                detail="Your cattle show up here once they are dropped off."
              />
            ) : (
              <ul className="flex flex-wrap gap-3">
                {here.map((animal) => (
                  <li key={animal.id}>
                    <Link
                      href={`/account/animals/${animal.id}`}
                      className="flex min-w-20 flex-col overflow-hidden rounded-density border-2 border-edge bg-panel text-ink hover:border-action focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
                    >
                      <EarTag animal={animal.face} size="lg" />
                      {animal.bred === undefined ? null : (
                        <span className="bg-calm/15 px-2 py-1 text-center text-sm font-semibold text-ink">
                          {animal.bred.checked === "bred" ? "Bred, confirmed" : "Bred"}
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section
            title="Your requests"
            actions={
              <Link href="/account/requests/new" className={buttonClass("primary")}>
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
                    className="flex flex-wrap items-baseline justify-between gap-2 py-2"
                  >
                    <span className="text-density text-ink">
                      {SERVICE_LABELS[request.kind]}, about {request.headCount} head
                    </span>
                    <Pill
                      tone={
                        request.status === "approved"
                          ? "calm"
                          : request.status === "declined"
                            ? "danger"
                            : "neutral"
                      }
                    >
                      {STATUS_LABELS[request.status]}
                    </Pill>
                  </li>
                ))}
              </ul>
            )}
            {view.requests.length > 0 ? (
              <Link
                href="/account/requests"
                className={`${LINK} mt-2 inline-flex min-h-target items-center`}
              >
                {waiting.length > 0 ? `All requests (${waiting.length} waiting)` : "All requests"}
              </Link>
            ) : null}
          </Section>
        </>
      ) : null}
    </>
  );
}
