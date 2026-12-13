"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import {
  Button,
  DetailList,
  EmptyState,
  PageHeader,
  PageBody,
  SafetyBadge,
  Section,
  optionLabel,
} from "@galaxy-farm/ui";
import {
  displayName,
  effectiveSlot,
  openAssignments,
  type Animal,
  type Contact,
  type Ulid,
  type Zone,
  type ZoneAssignment,
  birthDateLabel,
} from "@galaxy-farm/core";
import {
  ALL_HEALTH_RECORD_TYPES,
  boosterDue,
  type HealthRecord,
  type HealthRecordType,
  type WeightRecord,
} from "@galaxy-farm/module-cattle";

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
} from "@/app/(admin)/_components/animal-page";
import { comingUp, history } from "@/app/(admin)/admin/cattle/[id]/_components/animal-history";
import { HORSE_SEX_LABELS, HorseEditor } from "@/app/(admin)/admin/horses/_components/horse-editor";
import { logHref } from "@/app/(admin)/admin/log/_components/log-kinds";
import { PhotoPanel } from "@/app/_components/photo-panel";
import { RecordVisit } from "@/app/(admin)/admin/pets/_components/pet-health-panel";
import { HorseWeightForm } from "@/app/(admin)/admin/horses/_components/horse-weight-form";
import { HORSE_SECTION_SEGMENTS, horseHref, resolveAnimalSlug } from "@/lib/animal-slug";
import { animalNews, animalStory, pronounOf } from "@/lib/animal-story";
import type { LocalStoreName } from "@/lib/local/store";
import { useRecords, useStoresReady } from "@/lib/local/use-records";
import { RecordsWait } from "@/app/_components/records-wait";

/** What the horse page has open: a health visit of one type, or a weight. */
type HorsePanel =
  { readonly kind: "visit"; readonly type: HealthRecordType } | { readonly kind: "weight" };

/**
 * One horse (spec §7, §5.9; V2 Animal).
 *
 * The cow's page (look K5), for a module that is still mostly shells. Her name
 * and the news in one navy block, her story in a sentence or two, where she is
 * with Move her beside it; then six buttons for what happened, the farrier
 * first; then Coming up, one History, the photos, and handling and details
 * behind one disclosure. Move and Note go through the ＋ Log, which already
 * takes a horse for both.
 *
 * Health and weight are the pet page's health visit form and the shared weight
 * log, with the horse's own visit types (farrier, dental) added. The Log's
 * treatment form stays cattle-only: it carries the withdrawal and the medicine
 * fridge, which a horse's page does not write through.
 *
 * History and Coming up reuse the cow's builders with the horse's records:
 * moves, health and weights are the same rows, and the breeding inputs are
 * simply empty until §5.9's breeding shell is filled in.
 */
/** Every table the page draws from, so it paints once with all of it (no jump as each read lands). */
const READS: readonly LocalStoreName[] = [
  "animals",
  "zones",
  "zoneAssignments",
  "healthRecords",
  "weightRecords",
  "contacts",
];

export function HorseScreen({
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
  const { records: zones } = useRecords<Zone>("zones", query);
  const { records: placements } = useRecords<ZoneAssignment>("zoneAssignments", query);
  const { records: health } = useRecords<HealthRecord>("healthRecords", query);
  const { records: weightRecords } = useRecords<WeightRecord>("weightRecords", query);
  const { records: contacts } = useRecords<Contact>("contacts", query);
  const ready = useStoresReady(READS, propertyId);

  const [editing, setEditing] = useState(false);
  const [panel, setPanel] = useState<HorsePanel | undefined>();

  // One clock for the render, so the age and "coming up" agree.
  const asOf = useMemo(() => new Date(), []);

  const horses = useMemo(() => animals.filter((animal) => animal.species === "horse"), [animals]);
  const found = useMemo(
    () => resolveAnimalSlug(slug, horses, () => undefined, HORSE_SECTION_SEGMENTS),
    [slug, horses],
  );

  // An old address moves to the id, in an effect — navigating while
  // rendering updates the router mid-render, which React refuses.
  const moveTo = found?.stale === true ? found.animal : undefined;
  useEffect(() => {
    if (moveTo !== undefined) router.replace(horseHref(moveTo));
  }, [moveTo, router]);

  if (loading || !ready) return <RecordsWait />;

  if (found === undefined) {
    return (
      <PageBody>
        <PageHeader title="We couldn't find that horse" />
        <EmptyState
          title="No horse by that name"
          detail="Nothing on this device answers to that name or tag."
          action={
            <Link
              href="/admin/horses"
              className="inline-flex min-h-target items-center text-action underline"
            >
              Back to the herd
            </Link>
          }
        />
      </PageBody>
    );
  }

  const horse = found.animal;
  const name = displayName(horse);

  // Both slots, as on the cow's page: a horse in the barn is in a pen too.
  const indoorZoneIds = new Set(zones.filter((zone) => zone.indoor).map((zone) => zone.id));
  const standing = openAssignments(placements, horse.id).map((entry) => ({
    zone: zones.find((candidate) => candidate.id === entry.zoneId),
    slot: effectiveSlot(entry, indoorZoneIds),
    since: entry.periodFrom,
  }));
  const outside = standing.find((entry) => entry.slot === "outside");
  const inside = standing.find((entry) => entry.slot === "inside");
  const where = [outside?.zone?.name, inside?.zone?.name].filter(Boolean).join(" and ");
  const here = outside ?? inside;
  const zone = here?.zone;
  const they = pronounOf(horse);
  const working = horse.status === "active" || horse.status === "boarding";

  const horseWeights = weightRecords.filter((record) => record.animalId === horse.id);
  const lastWeight = [...horseWeights].sort(
    (left, right) => right.date.getTime() - left.date.getTime(),
  )[0];
  const belongsTo =
    horse.ownership === "client"
      ? // Whose she is may not be on this device; that she is not ours still is.
        (contacts.find((contact) => contact.id === horse.ownerId)?.name ?? "a customer")
      : undefined;
  // Her story: what she is and how old, and her last weight.
  const story = animalStory({
    animal: horse,
    kind: horse.sex === "unknown" ? "horse" : HORSE_SEX_LABELS[horse.sex].toLowerCase(),
    now: asOf,
    lastWeight:
      lastWeight === undefined ? undefined : { lb: lastWeight.weightLb, on: lastWeight.date },
  });
  const timeline = {
    animal: horse,
    animals,
    outsiders: [],
    zones,
    placements,
    health,
    weights: horseWeights,
    breedings: [],
    calvings: [],
    heats: [],
    now: asOf,
  };
  const ahead = comingUp(timeline);
  // The farrier's next visit is the one a horse's record says is due. Two
  // weeks' lead, so the chip appears before the visit is late.
  const farrierNext = boosterDue(
    health.filter((record) => record.animalId === horse.id && record.type === "farrier"),
    asOf,
    14,
  )[0];
  // The one thing to know first, in the navy block: that she has gone, or the farrier.
  const news = animalNews({
    animal: horse,
    care:
      farrierNext === undefined
        ? undefined
        : { label: "Farrier", dueOn: farrierNext.dueOn, overdue: farrierNext.overdue },
    now: asOf,
  });
  const past = [...history(timeline), ...noteRows(horse), ...deathRows(horse)].sort(
    (left, right) => right.date.getTime() - left.date.getTime(),
  );

  const handling = [
    { label: "Why", value: horse.safetyNotes },
    { label: "Care instructions", value: horse.customInstructions },
    { label: "Pen instructions", value: zone?.customInstructions },
  ].filter((item) => item.value !== undefined && item.value !== "");

  return (
    <PageBody>
      <AnimalHeader
        // Few horses wear a tag, so the badge says what she is instead.
        badge={horse.tagNumber ?? "Horse"}
        title={name}
        chip={
          horse.safetyLevel >= 4 ? (
            <SafetyBadge level={horse.safetyLevel} size="compact" />
          ) : undefined
        }
        // A customer's horse says whose she is under her name.
        facts={belongsTo === undefined ? "" : `Belongs to ${belongsTo}`}
        news={news}
        share={belongsTo === undefined ? story : [`Belongs to ${belongsTo}`, ...story]}
        action={<HeroEdit onClick={() => setEditing(true)} />}
      >
        {/* Why she is a handful, said before anybody goes into her pen. */}
        {horse.safetyLevel >= 4 && horse.safetyNotes !== undefined && horse.safetyNotes !== "" ? (
          <p className="text-sm text-danger">{horse.safetyNotes}</p>
        ) : null}
      </AnimalHeader>

      <AnimalStory sentences={story} />

      {here === undefined && !working ? null : (
        <WhereBlock
          they={they}
          zones={zones}
          zone={zone}
          label={where}
          since={here?.since}
          now={asOf}
          moveHref={
            working ? logHref({ kind: "move", animals: [horse.id], from: pathname }) : undefined
          }
        />
      )}

      {/* The farrier comes round oftener than anything else a horse has done. */}
      <WhatHappened
        subject="horse"
        more={
          <>
            <ActionButton
              icon="medicine"
              onClick={() => setPanel({ kind: "visit", type: "treatment" })}
            >
              Medicine
            </ActionButton>
            <ActionButton icon="vet" onClick={() => setPanel({ kind: "visit", type: "exam" })}>
              Vet visit
            </ActionButton>
            <ActionButton icon="vet" onClick={() => setPanel({ kind: "visit", type: "dental" })}>
              Dental
            </ActionButton>
            <ActionLink
              icon="move"
              href={logHref({ kind: "move", animals: [horse.id], from: pathname })}
            >
              Moved
            </ActionLink>
            <PhotoAction animalId={horse.id} propertyId={propertyId} actorId={actorId} />
          </>
        }
      >
        <ActionButton
          lead
          icon="treatment"
          onClick={() => setPanel({ kind: "visit", type: "farrier" })}
        >
          Farrier
        </ActionButton>
        <ActionButton icon="shot" onClick={() => setPanel({ kind: "visit", type: "vaccination" })}>
          Shot
        </ActionButton>
        <ActionButton icon="worming" onClick={() => setPanel({ kind: "visit", type: "deworming" })}>
          Wormed
        </ActionButton>
        <ActionButton icon="weight" onClick={() => setPanel({ kind: "weight" })}>
          Weighed
        </ActionButton>
        <ActionLink
          icon="note"
          href={logHref({ kind: "note", animals: [horse.id], from: pathname })}
        >
          Note
        </ActionLink>
      </WhatHappened>

      <ComingUpSection rows={ahead} />

      <HistorySection rows={past} name={name} />

      <PhotoPanel
        propertyId={propertyId}
        actorId={actorId}
        ownerEntity="Animal"
        ownerId={horse.id}
        recordName={name}
      />

      <MoreDisclosure label="Handling, care notes, details">
        <Section title="Handling">
          <div className="flex flex-col gap-3">
            <SafetyBadge level={horse.safetyLevel} showLabel />
            {handling.length === 0 ? null : <DetailList columns={1} items={handling} />}
          </div>
        </Section>
        <Section
          title="Details"
          actions={
            <Button variant="ghost" aria-haspopup="dialog" onClick={() => setEditing(true)}>
              Edit
            </Button>
          }
        >
          <DetailList
            items={[
              {
                label: "Date of birth",
                value:
                  horse.dob === undefined
                    ? undefined
                    : `${birthDateLabel(horse.dob)}${horse.dobIsEstimate ? " (estimated)" : ""}`,
              },
              { label: "Status", value: optionLabel(horse.status) },
              { label: "Ownership", value: horse.ownership === "own" ? "Ours" : "Client" },
              { label: "Tag or brand", value: horse.tagNumber },
              // Undated text only: the dated lines are already in History.
              { label: "Notes", value: undatedNotes(horse), wide: true },
            ].filter((item) => item.value !== undefined && item.value !== "")}
          />
        </Section>
      </MoreDisclosure>

      {panel?.kind === "visit" ? (
        <RecordVisit
          pets={[horse]}
          contacts={contacts}
          petId={horse.id}
          type={panel.type}
          types={ALL_HEALTH_RECORD_TYPES}
          propertyId={propertyId}
          actorId={actorId}
          onClose={() => setPanel(undefined)}
        />
      ) : null}
      {panel?.kind === "weight" ? (
        <HorseWeightForm
          horse={horse}
          weights={horseWeights}
          propertyId={propertyId}
          actorId={actorId}
          onClose={() => setPanel(undefined)}
        />
      ) : null}

      {editing ? (
        <HorseEditor
          key={horse.id}
          horse={horse}
          propertyId={propertyId}
          actorId={actorId}
          onClose={() => setEditing(false)}
          onDeleted={() => router.push("/admin/horses")}
        />
      ) : null}
    </PageBody>
  );
}
