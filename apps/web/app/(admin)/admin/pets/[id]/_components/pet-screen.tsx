"use client";

import { Phone } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
import { NotFoundTitle } from "@/lib/not-found-title";

import {
  AnimalFace,
  Button,
  Callout,
  Card,
  DetailList,
  EmptyState,
  optionLabel,
  PageBody,
  PageHeader,
  PlusIcon,
  SafetyBadge,
  Section,
} from "@galaxy-farm/ui";
import {
  headCountOf,
  displayName,
  formatMoney,
  isDialable,
  isOnFarm,
  openAssignments,
  primaryPhone,
  type Animal,
  type Contact,
  type FeedingPlan,
  type Ulid,
  type Zone,
  type ZoneAssignment,
  birthDateLabel,
} from "@galaxy-farm/core";
import type { HealthRecord, HealthRecordType } from "@galaxy-farm/module-cattle";
import type { FeedType } from "@galaxy-farm/module-feed";
import {
  ANIMAL_POISON_CONTROL,
  isPet,
  outstandingPetCare,
  petBriefing,
  petsOnFarm,
  type PetSpecies,
} from "@galaxy-farm/module-pets";

import {
  ActionButton,
  ActionLink,
  AnimalHeader,
  AnimalStory,
  ComingUpSection,
  deathRows,
  HeroEdit,
  HistorySection,
  MoreDisclosure,
  PhotoAction,
  noteRows,
  undatedNotes,
  WhatHappened,
  WhereBlock,
  type ActionIconName,
  type TimelineRow,
} from "@/app/(admin)/_components/animal-page";
import { formatDate } from "@/app/(admin)/admin/cattle/[id]/_components/animal-history";
import { OfficialIdSection } from "@/app/(admin)/admin/cattle/[id]/_components/official-id-section";
import { facts } from "@/app/(admin)/admin/cattle/[id]/_components/record-rows";
import { logHref } from "@/app/(admin)/admin/log/_components/log-kinds";
import { FeedingPlanEditor, PlanRows } from "@/app/(admin)/_components/feeding-plan-editor";
import {
  EditVisit,
  PET_HEALTH_LABELS,
  RecordVisit,
} from "@/app/(admin)/admin/pets/_components/pet-health-panel";
import {
  PetEditor,
  petSpeciesLabel,
  petSpeciesOf,
} from "@/app/(admin)/admin/pets/_components/pet-panel";
import type { Parent } from "@/app/(admin)/_components/nav-up";
import { setUpOverride } from "@/app/(admin)/_components/up-override";
import { PhotoPanel } from "@/app/_components/photo-panel";
import { describePlanLine } from "@/lib/feed-lines";
import { PET_SECTION_SEGMENTS, petHref, resolveAnimalSlug } from "@/lib/animal-slug";
import { animalNews, animalStory, pronounOf, type AnimalNews } from "@/lib/animal-story";
import {
  careRecordsFor,
  heartwormLinesFor,
  currentMedicinesFor,
  feedingLinesFor,
  plansFeeding,
  rabiesLineFor,
} from "@/lib/pet-care";
import { formatPhone, phoneHref } from "@/lib/phone-format";
import type { LocalStoreName } from "@/lib/local/store";
import { useRecords, useStoresReady } from "@/lib/local/use-records";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * One dog or one cat (spec §7, §5.8; V2 Animal).
 *
 * The cow's page (look K5), with the household's priorities. His name and the
 * news in one navy block, then straight under it what a sitter — or the other
 * owner, standing at the back door — checks on the spot: whether he bites,
 * what he eats, what he is on, and anything else the guide says. It is
 * `petBriefing`, the function the housesitter guide itself calls, so what is
 * read here is word for word what a helper will read.
 *
 * Then six buttons for what happened, the care that is due next first. A shot,
 * a medicine, a worming and a vet visit open the pets screen's own visit form
 * in a side panel, already on this pet; Note goes to the ＋ Log, which writes
 * notes for every animal; the feeding plan, a move and the camera wait under
 * More. None of them is a new write path — the Log's treatment form is
 * cattle-shaped (withdrawal, the medicine fridge), so a dog's shot stays on
 * the form that asks for its next-due date instead.
 *
 * Then Coming up (care the vet said would come round), one History newest
 * first, the photos, and the rest — rations in full, the microchip and tag
 * numbers, the details — behind one disclosure.
 *
 * Every number in the sitter's block dials when tapped (PETS-R13): the vet's,
 * each with the label it was saved under, and the animal poison line.
 */

/** A number to tap: read as a person writes it, dialed as digits (audit C15). */
function CallLink({ number, label }: { readonly number: string; readonly label?: string }) {
  // "ext. 204" or "n/a" typed in the phone box is shown as written and is no link.
  if (!isDialable(number)) return <span>{number}</span>;
  return (
    <a
      href={phoneHref("tel", number)}
      className="inline-flex min-h-target items-center gap-1.5 self-start font-semibold text-action underline-offset-4 hover:underline [font-variant-numeric:tabular-nums]"
    >
      <Phone aria-hidden size={18} weight="regular" className="shrink-0" />
      {formatPhone(number)}
      {label === undefined || label.trim() === "" ? null : (
        <span className="font-normal text-muted">{label}</span>
      )}
    </a>
  );
}

/**
 * How far ahead "Coming up" looks on a pet's own page.
 *
 * The pets list nags a fortnight out; on the pet's page the question is
 * "when is his next rabies shot", and a year answers it.
 */
const LOOK_AHEAD_DAYS = 365;

/** Each species' own list, the Up link on its pets' pages. */
const PET_UP: Readonly<Record<PetSpecies, Parent>> = {
  dog: { href: "/admin/pets/dogs", label: "Dogs" },
  cat: { href: "/admin/pets/cats", label: "Cats" },
  reptile: { href: "/admin/pets/reptiles", label: "Reptiles" },
};

/** The visits a pet's page logs, as answers to "What happened?". */
const VISIT_TILES: readonly {
  readonly type: HealthRecordType;
  readonly icon: ActionIconName;
  readonly label: string;
}[] = [
  { type: "vaccination", icon: "shot", label: "Shot" },
  { type: "deworming", icon: "worming", label: "Wormed" },
  { type: "exam", icon: "vet", label: "Vet visit" },
  { type: "treatment", icon: "medicine", label: "Medicine" },
];

/** The page's own panels: at most one open at a time. */
type Panel =
  | { readonly kind: "visit"; readonly type: HealthRecordType }
  | { readonly kind: "edit-visit"; readonly entry: HealthRecord }
  | { readonly kind: "ration"; readonly plan: FeedingPlan | undefined }
  | { readonly kind: "pet" };

/** Every table the page draws from, so it paints once with all of it (no jump as each read lands). */
const READS: readonly LocalStoreName[] = [
  "animals",
  "healthRecords",
  "feedingPlans",
  "feedTypes",
  "contacts",
  "zones",
  "zoneAssignments",
];

export function PetScreen({
  slug,
  propertyId,
  actorId,
}: {
  readonly slug: string;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const query = { propertyId };
  const { records: animals, loading } = useRecords<Animal>("animals", query);
  const { records: health } = useRecords<HealthRecord>("healthRecords", query);
  const { records: plans } = useRecords<FeedingPlan>("feedingPlans", query);
  const { records: feeds } = useRecords<FeedType>("feedTypes", query);
  const { records: contacts } = useRecords<Contact>("contacts", query);
  const { records: zones } = useRecords<Zone>("zones", query);
  const { records: assignments } = useRecords<ZoneAssignment>("zoneAssignments", query);
  const ready = useStoresReady(READS, propertyId);

  const [panel, setPanel] = useState<Panel | undefined>();
  const sitterId = useId();

  // One clock for the render, so the age, "on now" and "overdue" agree.
  const asOf = useMemo(() => new Date(), []);

  // Every dog and cat, gone ones too: an old link to a dog that has died
  // should still open his history rather than say there is no such pet.
  const pets = useMemo(() => animals.filter(isPet), [animals]);
  const found = useMemo(
    () => resolveAnimalSlug(slug, pets, () => undefined, PET_SECTION_SEGMENTS),
    [slug, pets],
  );

  // An old address moves to the id, in an effect — navigating while
  // rendering updates the router mid-render, which React refuses.
  const moveTo = found?.stale === true ? found.animal : undefined;
  useEffect(() => {
    if (moveTo !== undefined) router.replace(petHref(moveTo));
  }, [moveTo, router]);

  // The address is /admin/pets/<name> whatever the species, so the way up is
  // the species' own list, said here by the page that knows the species.
  const up = found === undefined ? undefined : PET_UP[found.animal.species as PetSpecies];
  useEffect(() => {
    if (up === undefined) return;
    return setUpOverride(pathname, up);
  }, [pathname, up]);

  // The browser tab shows the pet's name, not the kind of page (audit C7).
  const tabName = found?.animal.name;
  useEffect(() => {
    if (tabName) document.title = tabName;
  }, [tabName]);

  if (loading || !ready) return <RecordsWait />;

  if (found === undefined) {
    return (
      <PageBody>
        <NotFoundTitle propertyId={propertyId} />
        <PageHeader title="Not found" />
        <EmptyState
          title="No pet by that name"
          detail="Nothing on this device answers to that name or tag."
          action={
            <Link
              href="/admin/animals"
              className="inline-flex min-h-target items-center text-action underline"
            >
              Back to the animals
            </Link>
          }
        />
      </PageBody>
    );
  }

  const pet = found.animal;
  const name = displayName(pet);
  // Who may share a bowl with him: the household, and him even if he is gone.
  const household = petsOnFarm(animals);
  const bowlmates = household.some((held) => held.id === pet.id) ? household : [pet, ...household];

  const mine = health.filter((record) => record.animalId === pet.id);
  const rations = plansFeeding(pet.id, plans);
  const vet = contacts.find((contact) => contact.tags.includes("vet"));
  const vetPhone = vet === undefined ? undefined : primaryPhone(vet);
  const briefing = petBriefing({
    pet,
    feeding: feedingLinesFor(pet.id, plans, feeds, animals).map((text) => ({ text })),
    medicines: currentMedicinesFor(pet.id, health, asOf),
    rabies: rabiesLineFor(pet, health, asOf),
    ...(vet === undefined
      ? {}
      : { vetName: vet.name, ...(vetPhone === undefined ? {} : { vetPhone }) }),
  });

  // A pet that has died keeps its page as a record: no meal to serve, nothing
  // for a sitter to do, nothing coming up.
  const died = pet.status === "deceased";
  const care = died ? [] : outstandingPetCare(careRecordsFor(mine), asOf, LOOK_AHEAD_DAYS);
  // Warned while it is still in the family's care: a retired dog too.
  const stillHere = ["active", "retired", "boarding"].includes(pet.status);
  const heartworm = stillHere ? heartwormLinesFor(pet, health, asOf) : [];

  // The chip is how he handles; the news is the one thing to know first, with
  // overdue care ahead of the ration: an overdue shot is the one thing on this
  // page a helper cannot fix.
  const chip =
    !died && briefing.handleWithCare ? (
      <SafetyBadge level={pet.safetyLevel} size="compact" />
    ) : undefined;
  const late = care.find((need) => need.status === "overdue");
  const quiet: AnimalNews | undefined =
    died || !isOnFarm(pet)
      ? undefined
      : briefing.feeding.length === 0
        ? { text: "No feeding plan", tone: "plain" }
        : briefing.medicines.length > 0
          ? { text: "On medication", tone: "plain" }
          : undefined;
  const news =
    animalNews({
      animal: pet,
      care:
        late === undefined ? undefined : { label: late.label, dueOn: late.dueOn, overdue: true },
      now: asOf,
    }) ?? quiet;

  const they = pronounOf(pet);
  const story = animalStory({
    animal: pet,
    kind: `${pet.sex === "male" || pet.sex === "female" ? `${pet.sex} ` : ""}${petSpeciesLabel(pet).toLowerCase()}`,
    now: asOf,
  });

  // Where he is: a guardian dog's pasture, a barn cat's barn, or, with no
  // place recorded, the house, which is where a pet lives (Eli, 2026-12-15).
  const placed = openAssignments(assignments, pet.id)
    .map((assignment) => ({
      zone: zones.find((zone) => zone.id === assignment.zoneId),
      since: assignment.periodFrom,
    }))
    .filter((entry): entry is { zone: Zone; since: Date } => entry.zone !== undefined)
    .sort((left, right) => Number(left.zone.indoor) - Number(right.zone.indoor));
  const moveHref = logHref({ kind: "move", animals: [pet.id], from: pathname });

  const contactName = (id: Ulid | undefined) =>
    id === undefined ? undefined : contacts.find((held) => held.id === id)?.name;

  const ahead: TimelineRow[] = care.map((need) => {
    const record = mine.find((entry) => entry.id === need.recordId);
    return {
      key: `care:${need.recordId}`,
      date: need.dueOn,
      title: need.label,
      line: `${need.status === "overdue" ? "was due" : "due"} ${formatDate(need.dueOn)}`,
      chip:
        need.status === "overdue"
          ? { tone: "danger", label: "Overdue" }
          : need.status === "due"
            ? { tone: "action", label: "Today" }
            : { tone: "action", label: `in ${need.daysUntil}d` },
      ...(record === undefined
        ? {}
        : {
            onSelect: () => setPanel({ kind: "edit-visit", entry: record }),
            selectLabel: `Edit ${need.label}`,
          }),
    };
  });

  const past: TimelineRow[] = [
    ...mine.map((record): TimelineRow => ({
      key: `health:${record.id}`,
      date: record.date,
      title: record.product ?? PET_HEALTH_LABELS[record.type],
      line: facts(
        formatDate(record.date),
        record.product === undefined ? undefined : PET_HEALTH_LABELS[record.type],
        contactName(record.vetContactId) ?? record.administeredBy,
        record.boosterDueOn === undefined ? undefined : `next ${formatDate(record.boosterDueOn)}`,
        record.cost === undefined ? undefined : formatMoney(record.cost),
      ),
      onSelect: () => setPanel({ kind: "edit-visit", entry: record }),
      selectLabel: `Edit ${PET_HEALTH_LABELS[record.type]}, ${formatDate(record.date)}`,
    })),
    // A ration has no date of its own beyond when it was written, which is
    // the day his food changed — worth a line in his history.
    ...rations.map((plan): TimelineRow => ({
      key: `ration:${plan.id}`,
      date: plan.createdAt,
      title: `Feeding plan written: ${plan.name}`,
      line: facts(formatDate(plan.createdAt), plan.active ? undefined : "paused"),
      onSelect: () => setPanel({ kind: "ration", plan }),
      selectLabel: `Edit ${plan.name}`,
    })),
    ...noteRows(pet),
    ...deathRows(pet, () => setPanel({ kind: "pet" })),
  ].sort((left, right) => right.date.getTime() - left.date.getTime());

  // The feeding plan tile edits the one he has, or writes the first. With several,
  // it writes another — each is a row in the disclosure to open on its own.
  const onlyRation = rations.length === 1 ? rations[0] : undefined;

  // The care that is due next leads the buttons; a shot when nothing is.
  const nextType = mine.find((record) => record.id === care[0]?.recordId)?.type;
  const visitTiles = [...VISIT_TILES].sort(
    (left, right) => Number(right.type === nextType) - Number(left.type === nextType),
  );

  // Today's meal: every daily line of every live plan for him, morning first.
  // A plan on a weekly or alternate-day cycle is not today's meal, so it is not
  // listed here; the feeding plans below say when it runs.
  const DAILY = new Set(["once_daily", "twice_daily", "three_times_daily"]);
  const TIME_ORDER = { morning: 0, midday: 1, evening: 2, night: 3 } as const;
  const todaysMeals = rations
    .filter((plan) => plan.active)
    .flatMap((plan) => plan.lines.filter((line) => DAILY.has(line.frequency)))
    .sort((left, right) => TIME_ORDER[left.timeOfDay] - TIME_ORDER[right.timeOfDay])
    .map((line) => ({
      key: `${line.feedTypeId}:${line.timeOfDay}:${line.amount.amount}`,
      time: line.timeOfDay,
      text: describePlanLine(line, feeds),
    }));

  return (
    <PageBody>
      <AnimalHeader
        // A pet seldom wears a tag, so the badge says what he is instead.
        badge={pet.tagNumber ?? petSpeciesLabel(pet)}
        // His face once his color is known (Eli, 2026-12-16): his coat and his
        // collar, ringed so a black dog still shows on the navy.
        {...(pet.color === undefined
          ? {}
          : {
              mark: (
                <span className="shrink-0 rounded-density ring-2 ring-white/70">
                  <AnimalFace
                    name={name}
                    coat={pet.color}
                    collar={pet.collarColor}
                    decorative
                    size="md"
                  />
                </span>
              ),
            })}
        title={name}
        chip={chip}
        facts=""
        news={news}
        share={story}
        action={<HeroEdit onClick={() => setPanel({ kind: "pet" })} />}
      />

      <AnimalStory sentences={story} />

      {placed.length === 0 && (died || !isOnFarm(pet)) ? null : (
        <WhereBlock
          noneLabel="The house"
          they={they}
          zones={zones}
          zone={placed[0]?.zone}
          label={placed.map((entry) => entry.zone.name).join(" and ")}
          since={placed[0]?.since}
          now={asOf}
          moveHref={died || !isOnFarm(pet) ? undefined : moveHref}
        />
      )}

      {heartworm.length === 0 ? null : (
        <Callout tone="danger" title="Heartworm">
          {heartworm.map((line) => (
            <p key={line} className="m-0">
              {line}
            </p>
          ))}
        </Callout>
      )}

      {died ? null : (
        <Card weight="record" title="Today's meal">
          {todaysMeals.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="m-0 text-sm">No daily meal is written for {they.object}.</p>
              <Button
                variant="secondary"
                aria-haspopup="dialog"
                onClick={() => setPanel({ kind: "ration", plan: onlyRation })}
              >
                Write a feeding plan
              </Button>
            </div>
          ) : (
            <ul className="flex flex-col gap-1.5 text-sm">
              {todaysMeals.map((meal) => (
                <li key={meal.key} className="flex gap-2">
                  <span className="w-20 shrink-0 font-semibold capitalize">{meal.time}</span>
                  <span>{meal.text}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {/*
        What a sitter needs, before anything else on the page. Bordered and
        never folded away: it is read standing up, often by somebody who has
        never been in the house before. Not for a pet that has left the
        place: it is on no guide, and a sitter block would say it is.
      */}
      {died || !isOnFarm(pet) ? null : (
        <section
          aria-labelledby={sitterId}
          className="flex flex-col gap-3 rounded-density border border-rule bg-panel p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id={sitterId} className="text-ink">
              What a sitter needs
            </h2>
            <SafetyBadge level={pet.safetyLevel} showLabel />
          </div>
          <dl className="flex flex-col gap-3 text-sm">
            {briefing.safetyNotes === undefined ? null : (
              <div>
                <dt className="font-medium text-ink">Handling</dt>
                <dd className={briefing.handleWithCare ? "text-danger" : "text-muted"}>
                  {briefing.safetyNotes}
                </dd>
              </div>
            )}
            <div>
              <dt className="font-medium text-ink">Eats</dt>
              <dd className="text-muted">
                {briefing.feeding.length === 0 ? (
                  <span className="text-action">
                    Nothing written down — the guide will say so too.
                  </span>
                ) : (
                  <ul className="flex flex-col gap-1">
                    {briefing.feeding.map((entry) => (
                      <li key={entry}>{entry}</li>
                    ))}
                  </ul>
                )}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-ink">Medicine</dt>
              <dd className="text-muted">
                {briefing.medicines.length === 0 ? (
                  "Nothing on now."
                ) : (
                  <ul className="flex flex-col gap-1">
                    {briefing.medicines.map((entry) => (
                      <li key={entry}>{entry}</li>
                    ))}
                  </ul>
                )}
              </dd>
            </div>
            {briefing.instructions === undefined ? null : (
              <div>
                <dt className="font-medium text-ink">Instructions</dt>
                <dd className="whitespace-pre-line text-muted">{briefing.instructions}</dd>
              </div>
            )}
            {briefing.rabies === undefined ? null : (
              <div>
                <dt className="font-medium text-ink">Rabies</dt>
                <dd className="text-muted">{briefing.rabies}</dd>
              </div>
            )}
            {vet === undefined ? null : (
              <div>
                <dt className="font-medium text-ink">Vet</dt>
                <dd className="flex flex-col text-muted">
                  <span>{vet.name}</span>
                  {vet.phones.map((phone, index) => (
                    <CallLink
                      key={`${index}-${phone.number}`}
                      number={phone.number}
                      label={phone.label}
                    />
                  ))}
                </dd>
              </div>
            )}
            <div>
              <dt className="font-medium text-ink">Poison control</dt>
              <dd className="flex flex-col text-muted">
                <span>{ANIMAL_POISON_CONTROL.note}</span>
                <CallLink
                  number={ANIMAL_POISON_CONTROL.phone}
                  label={ANIMAL_POISON_CONTROL.company}
                />
              </dd>
            </div>
          </dl>
        </section>
      )}

      {died ? null : (
        <WhatHappened
          subject="pet"
          more={
            <>
              <ActionButton
                icon="food"
                onClick={() => setPanel({ kind: "ration", plan: onlyRation })}
              >
                Feeding plan
              </ActionButton>
              <ActionLink icon="move" href={moveHref}>
                Moved
              </ActionLink>
              <PhotoAction animalId={pet.id} propertyId={propertyId} actorId={actorId} />
            </>
          }
        >
          {visitTiles.map((tile, index) => (
            <ActionButton
              key={tile.type}
              lead={index === 0}
              icon={tile.icon}
              onClick={() => setPanel({ kind: "visit", type: tile.type })}
            >
              {tile.label}
            </ActionButton>
          ))}
          <ActionLink
            icon="note"
            href={logHref({ kind: "note", animals: [pet.id], from: pathname })}
          >
            Note
          </ActionLink>
        </WhatHappened>
      )}

      {died ? null : <ComingUpSection rows={ahead} />}

      <HistorySection rows={past} name={name} />

      <PhotoPanel
        propertyId={propertyId}
        actorId={actorId}
        ownerEntity="Animal"
        ownerId={pet.id}
        recordName={name}
      />

      <MoreDisclosure label="Feeding, microchip and details">
        <Section
          title="Feeding"
          actions={
            <Button
              variant="ghost"
              aria-haspopup="dialog"
              onClick={() => setPanel({ kind: "ration", plan: undefined })}
            >
              <PlusIcon />
              Feeding plan
            </Button>
          }
        >
          {rations.length === 0 ? (
            <p className="text-sm text-action">Nothing written down.</p>
          ) : (
            <PlanRows
              label={`${name}'s feeding plans`}
              plans={rations}
              feeds={feeds}
              animals={bowlmates}
              onOpen={(plan) => setPanel({ kind: "ration", plan })}
            />
          )}
        </Section>

        <OfficialIdSection animal={pet} propertyId={propertyId} actorId={actorId} />

        <Section
          title="Details"
          actions={
            <Button
              variant="ghost"
              aria-haspopup="dialog"
              onClick={() => setPanel({ kind: "pet" })}
            >
              Edit
            </Button>
          }
        >
          <DetailList
            items={[
              {
                label: "Date of birth",
                value:
                  pet.dob === undefined
                    ? undefined
                    : `${birthDateLabel(pet.dob)}${pet.dobIsEstimate ? " (a guess)" : ""}`,
              },
              { label: "Status", value: optionLabel(pet.status) },
              {
                label: "Colony",
                value: headCountOf(pet) > 1 ? `${headCountOf(pet)} cats` : undefined,
              },
              { label: "Working dog", value: pet.working === true ? "Yes" : undefined },
              {
                label: pet.sex === "female" ? "Spayed" : pet.sex === "male" ? "Neutered" : "Fixed",
                value: pet.fixed === undefined ? undefined : pet.fixed ? "Yes" : "No",
              },
              { label: "Tag", value: pet.tagNumber },
              {
                label: "Vet",
                value:
                  vet === undefined ? undefined : (
                    <span className="flex flex-col">
                      {vet.name}
                      {vet.phones.map((phone, index) => (
                        <CallLink
                          key={`${index}-${phone.number}`}
                          number={phone.number}
                          label={phone.label}
                        />
                      ))}
                    </span>
                  ),
              },
              // Undated text only: the dated lines are already in History.
              {
                label: "Notes",
                value: undatedNotes(pet),
                wide: true,
              },
            ].filter((item) => item.value !== undefined && item.value !== "")}
          />
        </Section>
      </MoreDisclosure>

      {panel?.kind === "visit" ? (
        <RecordVisit
          pets={[pet]}
          contacts={contacts}
          petId={pet.id}
          type={panel.type}
          propertyId={propertyId}
          actorId={actorId}
          onClose={() => setPanel(undefined)}
        />
      ) : null}
      {panel?.kind === "edit-visit" ? (
        <EditVisit
          key={panel.entry.id}
          entry={panel.entry}
          pets={[pet]}
          contacts={contacts}
          propertyId={propertyId}
          actorId={actorId}
          onClose={() => setPanel(undefined)}
        />
      ) : null}
      {panel?.kind === "ration" ? (
        <FeedingPlanEditor
          key={panel.plan?.id ?? "new"}
          plan={panel.plan}
          species={pet.species}
          startWith={[pet.id]}
          lockSpecies
          animals={bowlmates}
          feeds={feeds}
          propertyId={propertyId}
          actorId={actorId}
          onClose={() => setPanel(undefined)}
        />
      ) : null}
      {panel?.kind === "pet" ? (
        <PetEditor
          key={pet.id}
          pet={pet}
          health={health}
          plans={plans}
          propertyId={propertyId}
          actorId={actorId}
          onClose={() => setPanel(undefined)}
          // Gone from the household, so back to the list it was opened from.
          onDeleted={() => router.push(`/admin/pets/${petSpeciesOf(pet)}s`)}
        />
      ) : null}
    </PageBody>
  );
}
