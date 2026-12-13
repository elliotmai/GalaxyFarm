import { CaretRight, Phone } from "@phosphor-icons/react/dist/ssr";
import type { ReactNode } from "react";

import { AnimalFace, Callout, EmptyState, SafetyBadge, faceOf } from "@galaxy-farm/ui";
import type { ChoreEntry, Ulid } from "@galaxy-farm/core";
import { composeGuide, doNotHandleList } from "@galaxy-farm/module-housesitting";
import { petBriefings, petsOnFarm } from "@galaxy-farm/module-pets";

import { SitterChores } from "@/app/(sitter)/sitter/_components/sitter-chores";
import { TryAgain } from "@/app/_components/keep-last-good";
import {
  guideChores,
  guideEmergencyContacts,
  guideFeedingPlans,
  guidePeople,
  guidePoisonLine,
  guideSpendingLimit,
  guideVets,
  guideZonesFrom,
  type GuideContact,
} from "@/lib/guide-composition";
import { wallClock } from "@/lib/farm-time";
import type { PeopleNames } from "@/lib/people-names";
import { currentMedicinesFor, feedingLinesFor, rabiesLineFor } from "@/lib/pet-care";
import { formatPhone, phoneHref } from "@/lib/phone-format";
import { guideIncludes, type SitterView } from "@/lib/sitter-store";

/**
 * The care guide as a helper reads it (spec §5.10).
 *
 * The same composition the admin preview and the printed PDF use, laid out
 * for a phone held in one hand at feeding time. The order is the order a
 * sitter needs things in, not the order the guide was written in:
 *
 * - **The dangerous animals lead the page**, above everything else, rather
 *   than sitting in their pen's section. Somebody reading the top of a phone
 *   screen and no further has to have read that part.
 * - **Today's jobs come next**, ticked in place — the one write a housesitter
 *   has, and the reason they opened the page this morning. Left and done are
 *   one line, and what was already finished folds to one gray line.
 * - **Help is one tap away from anywhere.** A bar pinned to the foot of the
 *   screen rings the first emergency number, and the full list sits straight
 *   under the jobs. Scrolling to the bottom of a guide to find the vet's
 *   number is not something to ask of somebody holding a calf.
 * - **The reference folds.** Pens, rations, pets and the routine are read
 *   once and looked up after, so each is one line with a count until opened.
 */

/** Formatted in the sitter's zone: this is drawn on a server running in UTC. */
function formatDay(date: Date, timeZone: string): string {
  return date.toLocaleDateString("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone,
  });
}

/**
 * An access window's ends are calendar dates, kept as UTC midnight, so they
 * are read back in UTC. In any other zone west of Greenwich, "15 June" would
 * show as the 14th.
 */
const formatDate = (date: Date): string =>
  date.toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** The page's own column: phone-width measure, a 16px gutter, clear of the call bar. */
function Column({
  children,
  callBar,
}: {
  readonly children: ReactNode;
  readonly callBar: boolean;
}) {
  return (
    <main
      className={[
        "mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 pt-5",
        callBar ? "pb-[calc(6.5rem+var(--safe-bottom))]" : "pb-10",
      ].join(" ")}
    >
      {children}
    </main>
  );
}

/** The guide's name and the day on one line. The farm's name is on the bar above. */
function Header({ title, day, timeZone }: { title: string; day?: Date; timeZone?: string }) {
  return (
    <header className="flex flex-wrap items-baseline gap-x-3">
      <h1 className="text-ink">{title}</h1>
      {day === undefined || timeZone === undefined ? null : (
        <p className="m-0 text-density text-muted">{formatDay(day, timeZone)}</p>
      )}
    </header>
  );
}

/** A section's heading, in the same slab the owner's Today sets its places in. */
function Label({ id, children }: { readonly id?: string; readonly children: ReactNode }) {
  return (
    <h2 id={id} className="font-heading text-lg font-bold text-ink">
      {children}
    </h2>
  );
}

const LIST =
  "flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel";

/**
 * Reference, folded to one line with a count.
 *
 * A `details` rather than a client toggle: this page renders on the server,
 * and a fold that needs JavaScript to open is a fold that stays shut on the
 * slow phone a guest is most likely to be holding.
 */
function Fold({
  title,
  fact,
  children,
}: {
  readonly title: string;
  readonly fact?: string;
  readonly children: ReactNode;
}) {
  return (
    <details className="group rounded-density border border-rule bg-panel">
      <summary className="flex min-h-target cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 items-center gap-2 font-semibold text-ink">
          <CaretRight
            aria-hidden
            size={16}
            weight="bold"
            className="shrink-0 text-muted transition-transform group-open:rotate-90"
          />
          <span className="min-w-0">{title}</span>
        </span>
        {fact === undefined ? null : <span className="shrink-0 text-sm text-muted">{fact}</span>}
      </summary>
      <div className="flex flex-col gap-3 border-t border-rule px-4 py-3">{children}</div>
    </details>
  );
}

function PhoneIcon() {
  return <Phone aria-hidden size={18} weight="regular" className="shrink-0" />;
}

/**
 * The number to ring, pinned to the foot of the screen.
 *
 * The first emergency contact with a number — `guideEmergencyContacts` already
 * puts those first — and a jump to the rest. Fixed rather than at the top of
 * the page so it is under the thumb whatever has been scrolled to.
 */
function CallBar({ first }: { readonly first: GuideContact & { readonly phone: string } }) {
  return (
    <nav
      aria-label="Get help"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-rule bg-panel px-4 pt-3 pb-[calc(0.75rem+var(--safe-bottom))]"
    >
      <div className="mx-auto flex max-w-2xl items-center gap-2">
        <a
          href={phoneHref("tel", first.phone)}
          className="flex min-h-[3.75rem] min-w-0 flex-1 items-center justify-center gap-2 rounded-density bg-action px-4 text-lg font-semibold text-action-ink"
        >
          <Phone aria-hidden size={24} weight="bold" className="shrink-0" />
          <span className="truncate">Call {first.name}</span>
        </a>
        <a
          href="#who-to-ring"
          className="flex min-h-[3.75rem] shrink-0 items-center rounded-density border border-edge px-4 font-semibold text-ink hover:bg-raised"
        >
          All numbers
        </a>
      </div>
    </nav>
  );
}

/**
 * The state with no number to ring: said where the Call button would be, so a
 * guest is not left looking for it. Pinned like the real one.
 */
function NoCallBar() {
  return (
    <nav
      aria-label="Get help"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-rule bg-panel px-4 pt-3 pb-[calc(0.75rem+var(--safe-bottom))]"
    >
      <p className="mx-auto max-w-2xl text-density text-danger">
        No vet or emergency number is written down yet. Ask whoever asked you to help before you
        need one.
      </p>
    </nav>
  );
}

export function SitterScreen({
  view,
  chores,
  day,
  timeZone,
  mayTick,
  actorId,
  names,
  closed,
  unavailable,
  photos = {},
}: {
  /** Records on the sitter's wall clock (`onWallClock`), for judging "today". */
  readonly view: SitterView;
  /** Real instants, for the browser to show in its own zone. */
  readonly chores: readonly ChoreEntry[];
  /** Now, as a real instant. */
  readonly day: Date;
  /** The sitter's device zone (`lib/request-time-zone.ts`). */
  readonly timeZone: string;
  readonly mayTick: boolean;
  /** The sitter, so their own ticks read "Done by you". */
  readonly actorId?: Ulid | undefined;
  /** Who ticked what, resolved on the server; never rejects. */
  readonly names?: Promise<PeopleNames> | undefined;
  /** Set when the visit window is why the page is empty. */
  readonly closed?: { readonly from: Date; readonly to: Date } | undefined;
  readonly unavailable?: string | undefined;
  /** Photo addresses by animal id, from `sitter-photos.ts`. Missing means the coat tile. */
  readonly photos?: Readonly<Record<string, string>>;
}) {
  if (closed !== undefined) {
    return (
      <Column callBar={false}>
        <Header title="Care guide" />
        <Callout tone="danger" title="This visit is over">
          <p>
            Your access ran {formatDate(closed.from)} to {formatDate(closed.to)}. An out-of-date
            guide is worse than none, so it is not shown outside those dates.
          </p>
          <p className="mt-2">Still helping out? Ask for the dates to be extended.</p>
        </Callout>
      </Column>
    );
  }

  // A read that failed says so and nothing else. It never prints an empty
  // list or "no number written down": those would be stated as facts, and
  // neither is known. (`KeepLastGood` shows the last page that loaded instead,
  // whenever this device has one.)
  if (unavailable !== undefined) {
    return (
      <Column callBar={false}>
        <Header title="Care guide" />
        <Callout tone="danger" title="Could not load the guide" actions={<TryAgain />}>
          {unavailable}
        </Callout>
      </Column>
    );
  }

  const { guide } = view;
  // On the same wall clock as `view`, so the guide's "today" is the sitter's.
  const now = wallClock(day, timeZone);

  const composed = composeGuide(
    guide ?? { title: "Care guide" },
    guideIncludes(guide, "pens")
      ? guideZonesFrom(
          view.zones,
          view.assignments,
          view.animals,
          now,
          guideIncludes(guide, "garden"),
        )
      : [],
    view.sections,
    now,
  );
  const dangerous = doNotHandleList(composed);
  const emergency = guideIncludes(guide, "emergency_contacts")
    ? guideEmergencyContacts(view.contacts)
    : [];
  const vets = guideIncludes(guide, "vet") ? guideVets(view.contacts) : [];
  const people = guidePeople(emergency, vets);
  const first = people.find(
    (person): person is GuideContact & { readonly phone: string } => person.phone !== undefined,
  );
  const routine = guideIncludes(guide, "chores") ? guideChores(view.templates, view.zones) : [];
  const feeding = guideIncludes(guide, "cattle_feeding")
    ? guideFeedingPlans(view.plans, view.feeds, view.animals, view.zones, view.assignments, now)
    : [];
  const pets = guideIncludes(guide, "pets")
    ? petBriefings(
        petsOnFarm(view.animals).map((pet) => ({
          pet,
          feeding: feedingLinesFor(pet.id, view.plans, view.feeds, view.animals).map((text) => ({
            text,
          })),
          medicines: currentMedicinesFor(pet.id, view.petHealth, now),
          rabies: rabiesLineFor(pet, view.petHealth, now),
        })),
      )
    : [];
  // The poison line closes the list and never takes the pinned Call button:
  // that one is for whoever knows the place.
  const ring = [...people, ...guidePoisonLine(pets)];
  const limit = guideSpendingLimit(guide);
  const head = composed.pens.reduce((sum, pen) => sum + pen.animals.length, 0);
  // Faces come from the animal records already on this page: no new read.
  const animalById = new Map(view.animals.map((animal) => [animal.id, animal] as const));

  return (
    <Column callBar={first !== undefined}>
      <Header title={composed.title} day={day} timeZone={timeZone} />

      {guide === undefined ? (
        <EmptyState
          title="No guide written yet"
          detail="Ask whoever asked you to help — nothing here is better than something nobody checked."
        />
      ) : null}

      {dangerous.length === 0 ? null : (
        <Callout tone="danger" title="Do not handle these on your own">
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {dangerous.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Callout>
      )}

      <SitterChores
        entries={chores}
        day={day}
        timeZone={timeZone}
        zones={view.zones}
        mayTick={mayTick}
        actorId={actorId}
        names={names}
      />

      {ring.length === 0 && limit === undefined ? null : (
        <section aria-labelledby="who-to-ring" className="flex scroll-mt-4 flex-col gap-2.5">
          <Label id="who-to-ring">Who to ring</Label>
          <ul className={LIST}>
            {ring.map((person) => (
              <li
                key={`${person.id}-${person.name}`}
                className="flex min-h-[64px] items-center gap-3 px-4 py-3"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-semibold text-ink">
                    {person.name}
                    {person.company === undefined ? null : (
                      <span className="font-normal text-muted"> · {person.company}</span>
                    )}
                  </span>
                  {person.note === undefined ? null : (
                    <span className="text-sm text-muted">{person.note}</span>
                  )}
                </span>
                {person.phone === undefined ? (
                  <span className="shrink-0 text-sm text-danger">No number</span>
                ) : (
                  <a
                    href={phoneHref("tel", person.phone)}
                    className="flex min-h-target shrink-0 items-center gap-1.5 rounded-density border border-action px-3 text-sm font-semibold text-action [font-variant-numeric:tabular-nums]"
                  >
                    <PhoneIcon />
                    {formatPhone(person.phone)}
                  </a>
                )}
              </li>
            ))}
            {limit === undefined ? null : (
              <li className="px-4 py-3 text-density text-ink">{limit}</li>
            )}
          </ul>
        </section>
      )}

      {composed.intro === undefined && composed.custom.length === 0 ? null : (
        <section aria-labelledby="good-to-know" className="flex flex-col gap-2.5">
          <Label id="good-to-know">Good to know</Label>
          {composed.intro === undefined ? null : (
            <p className="whitespace-pre-wrap rounded-density border border-rule bg-panel px-4 py-3 text-density text-ink">
              {composed.intro}
            </p>
          )}
          {composed.custom.map((section) => (
            <Fold key={section.id} title={section.title}>
              <p className="whitespace-pre-wrap text-density text-ink">{section.bodyMarkdown}</p>
            </Fold>
          ))}
        </section>
      )}

      {composed.pens.length === 0 &&
      feeding.length === 0 &&
      pets.length === 0 &&
      routine.length === 0 ? null : (
        <section aria-labelledby="the-animals" className="flex flex-col gap-2.5">
          <Label id="the-animals">The animals</Label>

          {composed.pens.length === 0 ? null : (
            <Fold title="The pens" fact={`${composed.pens.length} pens · ${head} head`}>
              {/* Worst first: the badge is the pen's level or its most
                  difficult occupant's, whichever is higher. */}
              {composed.pens.map((pen) => (
                <div key={pen.zoneId} className="flex flex-col gap-1">
                  <h3 className="flex flex-wrap items-center gap-2 text-density text-ink">
                    <SafetyBadge level={pen.effectiveLevel} showLabel size="compact" />
                    {pen.zoneName}
                  </h3>
                  {pen.animals.length === 0 ? (
                    <p className="text-sm text-muted">Empty</p>
                  ) : (
                    <ul className="flex flex-col gap-2 text-density text-ink">
                      {pen.animals.map((animal) => {
                        const record = animalById.get(animal.id);
                        return (
                          <li key={animal.id} className="flex min-w-0 items-center gap-3">
                            <AnimalFace
                              {...faceOf(record, animal.name)}
                              photoUrl={photos[animal.id]}
                              size="sm"
                            />
                            <span className="min-w-0">
                              {animal.name}
                              {animal.safetyNotes === undefined ? null : (
                                <span className="text-muted"> — {animal.safetyNotes}</span>
                              )}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {pen.instructions.length === 0 ? null : (
                    <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-ink">
                      {pen.instructions.map((instruction, index) => (
                        <li key={`${instruction.sourceId}-${index}`}>
                          {instruction.text}{" "}
                          <span className="text-muted">
                            ({instruction.source === "zone" ? "this pen" : instruction.sourceName})
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </Fold>
          )}

          {feeding.length === 0 ? null : (
            <Fold title="Feeding the cattle" fact={`${feeding.length}`}>
              {/* The one hint kept: some amounts are each, some are between
                  them, and scooping the wrong one is a real mistake. */}
              <p className="text-sm text-muted">
                Read the line under each heading before you scoop.
              </p>
              {feeding.map((plan) => (
                <div key={plan.id} className="flex flex-col gap-1">
                  <h3 className="text-density text-ink">
                    {plan.who}
                    <span className="font-body text-sm font-normal text-muted"> · {plan.name}</span>
                  </h3>
                  {plan.where === undefined ? null : (
                    <p className="text-sm text-muted">Fed at {plan.where}</p>
                  )}
                  {plan.portion === undefined ? null : (
                    <p className="text-sm text-muted">{plan.portion}</p>
                  )}
                  <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-ink">
                    {plan.lines.map((line, index) => (
                      <li key={`${plan.id}-${index}`}>{line}</li>
                    ))}
                  </ul>
                  {plan.notes === undefined ? null : (
                    <p className="whitespace-pre-wrap text-sm text-ink">{plan.notes}</p>
                  )}
                </div>
              ))}
            </Fold>
          )}

          {pets.length === 0 ? null : (
            <Fold title="The pets" fact={`${pets.length}`}>
              {pets.map((pet) => (
                <div key={pet.animalId} className="flex flex-col gap-1">
                  <div className="flex min-w-0 items-center gap-3">
                    <AnimalFace
                      name={pet.name}
                      photoUrl={photos[pet.animalId]}
                      coat={animalById.get(pet.animalId)?.color}
                      size="md"
                      decorative
                    />
                    <h3 className="flex min-w-0 flex-wrap items-center gap-2 text-density text-ink">
                      <SafetyBadge level={pet.safetyLevel} showLabel size="compact" />
                      {pet.name}
                      <span className="font-body text-sm font-normal text-muted">
                        {pet.species}
                      </span>
                    </h3>
                  </div>
                  {pet.safetyNotes === undefined ? null : (
                    <p className="text-sm text-ink">{pet.safetyNotes}</p>
                  )}
                  {pet.instructions === undefined ? null : (
                    <p className="whitespace-pre-wrap text-sm text-ink">{pet.instructions}</p>
                  )}
                  {pet.feeding.length === 0 ? (
                    <p className="text-sm text-danger">No feeding plan written down — ask first.</p>
                  ) : (
                    <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-ink">
                      {pet.feeding.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  )}
                  {pet.medicines.length === 0 ? null : (
                    <p className="text-sm text-ink">
                      <strong>On now:</strong> {pet.medicines.join("; ")}
                    </p>
                  )}
                  {pet.rabies === undefined ? null : (
                    <p className="text-sm text-ink">
                      <strong>Rabies:</strong> {pet.rabies}
                    </p>
                  )}
                </div>
              ))}
            </Fold>
          )}

          {routine.length === 0 ? null : (
            <Fold title="The routine" fact="beyond today">
              <ul className="flex flex-col gap-1.5 text-density text-ink">
                {routine.map((chore) => (
                  <li key={chore.id}>
                    <strong>{chore.when}</strong> — {chore.title}
                    {chore.zoneName === undefined ? null : (
                      <span className="text-muted"> ({chore.zoneName})</span>
                    )}
                    {chore.detail === undefined ? null : (
                      <span className="text-muted"> · {chore.detail}</span>
                    )}
                  </li>
                ))}
              </ul>
            </Fold>
          )}
        </section>
      )}

      {view.garden === undefined || !guideIncludes(guide, "garden") ? null : (
        <section aria-labelledby="the-garden" className="flex flex-col gap-2.5">
          <Label id="the-garden">The garden</Label>
          {[
            {
              title: "Water",
              lines: view.garden.water,
              fact: `${view.garden.water.length} bed${view.garden.water.length === 1 ? "" : "s"}`,
            },
            { title: "Ready to pick", lines: view.garden.pick, fact: `${view.garden.pick.length}` },
            { title: "Before you leave it", lines: view.garden.notes, fact: undefined },
          ]
            .filter((part) => part.lines.length > 0)
            .map((part) => (
              <Fold
                key={part.title}
                title={part.title}
                {...(part.fact === undefined ? {} : { fact: part.fact })}
              >
                <ul className="flex flex-col gap-1.5 text-density text-ink">
                  {part.lines.map((line) => (
                    <li key={line} className="whitespace-pre-wrap">
                      {line}
                    </li>
                  ))}
                </ul>
              </Fold>
            ))}
        </section>
      )}

      <p className="text-sm text-muted">Not covered here? Ring rather than guess. Thank you.</p>

      {first === undefined ? <NoCallBar /> : <CallBar first={first} />}
    </Column>
  );
}
