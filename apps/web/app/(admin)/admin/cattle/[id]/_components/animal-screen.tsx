"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
import type { ReactNode } from "react";

import {
  AnimalFace,
  Button,
  DetailList,
  Meter,
  EmptyState,
  Modal,
  PageBody,
  PageHeader,
  PlusIcon,
  SafetyBadge,
  Section,
  Select,
  TextArea,
  TextInput,
  useConfirmDelete,
  useToast,
  faceOf,
} from "@galaxy-farm/ui";
import {
  animalSchema,
  effectiveSlot,
  formatMoney,
  herdClash,
  openAssignments,
  ownedName,
  type Animal,
  type Contact,
  type OwnerNames,
  type Ulid,
  type Zone,
  type ZoneAssignment,
  birthDateLabel,
} from "@galaxy-farm/core";
import {
  animalsUnderWithdrawal,
  ASSOCIATIONS,
  awaitingCalving,
  ourBreedings,
  CATTLE_CLASS_SINGULAR,
  cattleClass,
  cattleProfileSchema,
  damsThatHaveCalved,
  describeComposition,
  describeCompositionSource,
  breedingHistoryByYear,
  HORN_CHOICES,
  HORN_LABELS,
  isPapered,
  papersRecord,
  producedLiveCalf,
  projectedDueDate,
  type Association,
  type BreedingRecord,
  type CalvingRecord,
  type CattleProfile,
  type ExternalAnimal,
  type ParentRef,
  type ResolvedComposition,
  type HealthRecord,
  type HeatRecord,
  hornsOf,
  type HornStatus,
  type Registration,
  type SaleRecord,
  type WeightRecord,
  birthOf,
  calfIdsOf,
  type FlushRecord,
} from "@galaxy-farm/module-cattle";
import {
  BreedingByYear,
  PapersCard,
  type ParentLink,
} from "@/app/(admin)/admin/cattle/[id]/_components/papers-card";
import { fromDateInput, toDateInput } from "@/lib/date-input";

import { AnimalEditor } from "@/app/_components/animal-editor";
import { AnimalActions, logHref } from "@/app/(admin)/admin/cattle/[id]/_components/animal-actions";
import {
  AnimalHeader,
  AnimalStory,
  ComingUpSection,
  HeroEdit,
  deathRows,
  DetailChips,
  HistorySection,
  WhereBlock,
} from "@/app/(admin)/_components/animal-page";
import { animalNews, animalStory, pronounOf } from "@/lib/animal-story";
import {
  comingUp,
  history,
  type TimelineInputs,
} from "@/app/(admin)/admin/cattle/[id]/_components/animal-history";
import {
  BreedComposition,
  BreedField,
  BreedingTab,
  FinanceTab,
  Pedigree,
  WeightsTab,
} from "@/app/(admin)/admin/cattle/[id]/_components/animal-tabs";
import { HerdPanels } from "@/app/(admin)/admin/cattle/[id]/_components/herd-panels";
import { GeneticsPanel } from "@/app/(admin)/admin/cattle/[id]/_components/genetics-panel";
import { HealthPapersSection } from "@/app/(admin)/admin/cattle/[id]/_components/health-papers-section";
import { OfficialIdSection } from "@/app/(admin)/admin/cattle/[id]/_components/official-id-section";
import { PhotoPanel } from "@/app/_components/photo-panel";
import { CATTLE_SECTION_SEGMENTS, animalHref, resolveAnimalSlug } from "@/lib/animal-slug";
import { compositionLookup, compositionOfAnimal } from "@/lib/composition";
import { useMutations } from "@/lib/local/mutations";
import { useGestationDays } from "@/lib/local/use-gestation-days";
import { useRecords, useStoresReady } from "@/lib/local/use-records";
import type { LocalStoreName } from "@/lib/local/store";
import { NotFoundTitle } from "@/lib/not-found-title";
import { CalfBornButton } from "@/app/(admin)/admin/customers/[id]/_components/calves-here";
import { labelerFor, ownerNamesById } from "@/lib/cattle-names";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * One animal (spec §7, §5.2; V2 Animal).
 *
 * Read top to bottom it answers, in order: who is she, what do I want to
 * record about her, what is coming, and what has happened. The top is the
 * same anatomy as her row in the herd — tag, name, one line, at most one chip
 * — so the page reads as that row opened. Then eight big buttons that open the
 * Log flow with her already chosen; then "Coming up"; then one History list,
 * newest first, merging what used to sit under three tabs. Everything a
 * working week does not reach for — pedigree, papers, genetics, money — is one
 * disclosure at the bottom, and every one of those views still works there.
 *
 * The URL is a slug, not an id — see `lib/animal-slug.ts`. The record is found
 * by walking the herd on the device rather than by a keyed lookup, which is
 * cheap at this size and is what lets an old link keep resolving after a cow
 * is renamed or finally tagged.
 */

export function AnimalScreen({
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
  const { show } = useToast();
  // Editing who she is: tags, color, name, sex, birthday, where she is. It was
  // only reachable through "Edit description" under the fold, which is why
  // cattle looked uneditable (Eli, 2026-12-01).
  const [editing, setEditing] = useState(false);
  const { records: animals, loading } = useRecords<Animal>("animals", { propertyId });
  const contactQuery = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: contacts } = useRecords<Contact>("contacts", contactQuery);
  const owners = useMemo(() => ownerNamesById(contacts), [contacts]);
  const label = useMemo(() => labelerFor(contacts), [contacts]);
  const { records: profiles } = useRecords<CattleProfile>("cattleProfiles", { propertyId });
  const { records: outsiders } = useRecords<ExternalAnimal>("externalAnimals", { propertyId });
  const gestationDays = useGestationDays(propertyId);
  const { records: zones } = useRecords<Zone>("zones", { propertyId });
  const { records: placements } = useRecords<ZoneAssignment>("zoneAssignments", { propertyId });
  const { records: health } = useRecords<HealthRecord>("healthRecords", { propertyId });
  const { records: breedings } = useRecords<BreedingRecord>("breedingRecords", { propertyId });
  const { records: calvings } = useRecords<CalvingRecord>("calvingRecords", { propertyId });
  const { records: weights } = useRecords<WeightRecord>("weightRecords", { propertyId });
  const { records: heats } = useRecords<HeatRecord>("heatRecords", { propertyId });
  const { records: flushes } = useRecords<FlushRecord>("flushRecords", { propertyId });
  const { records: sales } = useRecords<SaleRecord>("saleRecords", { propertyId });
  const ready = useStoresReady(READS, propertyId);

  // One clock for the whole render, so the age, the class and the due date
  // cannot disagree with each other on the morning of a birthday.
  const asOf = useMemo(() => new Date(), []);

  const registrationOf = useMemo(() => {
    const byAnimal = new Map(profiles.map((profile) => [profile.animalId, profile]));
    return (animal: { id: Ulid }) => byAnimal.get(animal.id)?.registrations[0]?.regNumber;
  }, [profiles]);

  const found = useMemo(
    () => resolveAnimalSlug(slug, animals, registrationOf, CATTLE_SECTION_SEGMENTS),
    [slug, animals, registrationOf],
  );

  // Somebody who arrived by an old address is moved to the id. In an effect,
  // not during render: navigating while rendering updates the router
  // mid-render, which React refuses and reports as an error.
  const moveTo = found?.stale === true ? animalHref(found.animal) : undefined;
  useEffect(() => {
    if (moveTo !== undefined) router.replace(moveTo);
  }, [moveTo, router]);

  // The browser tab shows her name, not the kind of page (audit C7).
  const tabName =
    found === undefined
      ? undefined
      : ownedName(
          found.animal,
          found.animal.ownerId === undefined ? undefined : owners.get(found.animal.ownerId),
        );
  useEffect(() => {
    if (tabName !== undefined) document.title = tabName;
  }, [tabName]);

  if (loading || !ready) return <RecordsWait />;

  if (found === undefined) {
    return (
      <PageBody>
        <NotFoundTitle propertyId={propertyId} />
        <PageHeader title="Not found" />
        <EmptyState
          title="No animal by that name"
          detail="Nothing on this device answers to that tag, registration, or name."
          action={
            <Link
              href="/admin/cattle"
              className="inline-flex min-h-target items-center text-action underline"
            >
              Back to the herd
            </Link>
          }
        />
      </PageBody>
    );
  }

  const animal = found.animal;
  const owner = animal.ownerId === undefined ? undefined : owners.get(animal.ownerId);
  // A customer's cow is titled the way she is called in every list: "Philly",
  // "Green 75" (Eli, 2026-12-03). Ours keep their own name.
  const title = ownedName(animal, owner);
  const profile = profiles.find((entry) => entry.animalId === animal.id);

  /**
   * What breed she is, and where that answer came from.
   *
   * The papers win. Where there are none it is worked out from the parents,
   * walked back until something *is* papered — so a commercial cow out of two
   * registered animals still gets a real makeup rather than a blank.
   */
  const breeding = compositionOfAnimal(animal.id, compositionLookup(profiles, outsiders));
  // Both slots, not just one. `currentAssignment` defaults to the legacy
  // `primary` slot, so a cow standing in the barn — an `inside` assignment —
  // read as unassigned on her own page while the pen board showed her in it.
  const indoorZoneIds = new Set(zones.filter((entry) => entry.indoor).map((entry) => entry.id));
  const standing = openAssignments(placements, animal.id).map((entry) => ({
    assignment: entry,
    zone: zones.find((candidate) => candidate.id === entry.zoneId),
    slot: effectiveSlot(entry, indoorZoneIds),
  }));

  // The outside pen is the one people mean by "where is she", so it leads.
  const outside = standing.find((entry) => entry.slot === "outside");
  const inside = standing.find((entry) => entry.slot === "inside");
  const zone = (outside ?? inside)?.zone;

  // #15: a withdrawal must be unmissable here. Selling or slaughtering an
  // animal inside one is a residue violation, and the person about to do it is
  // usually looking at this page — so it is the news in the navy block, and
  // leads "Coming up" with the date she clears and what put her there.
  const withdrawal = animalsUnderWithdrawal(health, asOf).find(
    (entry) => entry.animalId === animal.id,
  );

  // The same class and the same chip her herd row shows, worked out the same
  // way, so the list and the page never describe one cow two ways.
  const kind = cattleClass(animal, asOf, {
    hasCalved: damsThatHaveCalved(calvings, breedings).has(animal.id),
  });
  // A customer's cow carries no due date here: when she calves is her owner's.
  // The breeding she is carrying from, soonest due first.
  const carrying = awaitingCalving(ourBreedings(breedings, [animal]), calvings, asOf, {
    defaultGestationDays: gestationDays,
  })
    .filter((record) => record.damId === animal.id)
    .map((record) => ({ record, due: projectedDueDate(record, gestationDays) }))
    .sort((left, right) => left.due.getTime() - right.due.getTime())[0];
  const due = carrying?.due;

  // The one thing to know first, in the navy block (look K5).
  const news = animalNews({
    animal,
    withdrawal,
    due,
    now: asOf,
  });
  const they = pronounOf(animal);
  const here = outside ?? inside;
  const where = [outside?.zone?.name, inside?.zone?.name].filter(Boolean).join(" and ");
  const working = animal.status === "active" || animal.status === "boarding";

  const timeline: TimelineInputs = {
    animal,
    animals,
    outsiders,
    gestationDays,
    label,
    zones,
    placements,
    health,
    weights,
    breedings,
    calvings,
    heats,
    flushes,
    now: asOf,
  };
  const ahead = comingUp(timeline);
  const past = [...history(timeline), ...deathRows(animal)].sort(
    (left, right) => right.date.getTime() - left.date.getTime(),
  );

  // The papers, as the old herd sheets had them (docs/herd-records-mapping.md).
  // Names are resolved here so the card, the table and the CSV agree. Nothing is
  // hidden for a customer's cow: she gets the same fields and her owner's name.
  const parentLinkOf = (ref: ParentRef | undefined): ParentLink | undefined => {
    if (ref === undefined) return undefined;
    if (ref.kind === "animal") {
      const parent = animals.find((entry) => entry.id === ref.id);
      if (parent === undefined) return undefined;
      return { label: label(parent), href: animalHref(parent) };
    }
    const outside = outsiders.find((entry) => entry.id === ref.id);
    if (outside === undefined) return undefined;
    return {
      label:
        outside.regNumber === undefined ? outside.name : `${outside.name} ${outside.regNumber}`,
    };
  };
  const sireLabelOf = (record: BreedingRecord): string => {
    if (record.bullId !== undefined) {
      const bull = animals.find((entry) => entry.id === record.bullId);
      if (bull !== undefined) return label(bull);
    }
    if (record.sireExternalId !== undefined) {
      const outside = outsiders.find((entry) => entry.id === record.sireExternalId);
      if (outside !== undefined) return outside.name;
    }
    if (record.sireName !== undefined && record.sireName.trim() !== "") {
      return record.sireName.trim();
    }
    return record.semenInventoryId === undefined ? "" : "Straw from the tank";
  };
  const parentNameOf = (ref: ParentRef | undefined): string | undefined => {
    if (ref === undefined) return undefined;
    if (ref.kind === "animal") {
      const parent = animals.find((entry) => entry.id === ref.id);
      return parent === undefined ? undefined : label(parent);
    }
    return outsiders.find((entry) => entry.id === ref.id)?.name;
  };
  const ownerText = (names: OwnerNames | undefined): string | undefined => {
    const text = [names?.first, names?.last]
      .filter((part): part is string => part !== undefined && part.trim() !== "")
      .join(" ");
    return text === "" ? undefined : text;
  };
  const calfRecord = calvings.find((entry) => calfIdsOf(entry).includes(animal.id));
  const embryoBreeding =
    calfRecord?.breedingRecordId === undefined
      ? undefined
      : breedings.find(
          (entry) => entry.id === calfRecord.breedingRecordId && entry.method === "ET",
        );
  const lastSale = sales
    .filter((entry) => entry.animalId === animal.id)
    .sort((left, right) => right.date.getTime() - left.date.getTime())[0];
  const papers = papersRecord({
    animal,
    profile,
    classLabel: kind === undefined ? animal.sex : CATTLE_CLASS_SINGULAR[kind],
    sire: parentLinkOf(profile?.sire)?.label,
    dam: parentLinkOf(profile?.dam)?.label,
    owner: animal.ownership === "client" ? ownerText(owner) : undefined,
    // Its own weight, when it was one of twins.
    calvingBirthWeightLb:
      calfRecord === undefined ? undefined : birthOf(calfRecord, animal.id)?.birthWeightLb,
    embryoTransferOn: embryoBreeding?.date,
  });
  const breedingRows = breedingHistoryByYear({
    damId: animal.id,
    breedings,
    calvings,
    gestationDays,
    sireOf: sireLabelOf,
  });

  const tag = animal.tagNumber;
  const belongsTo =
    animal.ownership !== "client"
      ? undefined
      : (ownerText(owner) ??
        contacts.find((contact) => contact.id === animal.ownerId)?.name ??
        // Whose she is may not be on this device; that she is not ours still is.
        "a customer");

  // Her story in sentences, from the same records the rest of the page reads.
  const lastCalving = calvings
    .filter((entry) => entry.damId === animal.id)
    .sort((left, right) => right.date.getTime() - left.date.getTime())[0];
  // The first calf of it that lived.
  const lastCalfId = lastCalving === undefined ? undefined : calfIdsOf(lastCalving)[0];
  const lastCalfAnimal =
    lastCalfId === undefined ? undefined : animals.find((entry) => entry.id === lastCalfId);
  const lastHeat = heats
    .filter((entry) => entry.animalId === animal.id)
    .sort((left, right) => right.observedAt.getTime() - left.observedAt.getTime())[0];
  const lastWeight = weights
    .filter((entry) => entry.animalId === animal.id)
    .sort((left, right) => right.date.getTime() - left.date.getTime())[0];
  const carryingSire = carrying === undefined ? "" : sireLabelOf(carrying.record);
  const story = animalStory({
    animal,
    kind: kind === undefined ? undefined : CATTLE_CLASS_SINGULAR[kind].toLowerCase(),
    now: asOf,
    breed:
      breeding.composition.length === 0
        ? animal.breed === undefined || animal.breed === ""
          ? undefined
          : [animal.breed]
        : describeComposition(breeding.composition).split(" · "),
    breedFromParents: breeding.source === "parents",
    // A parent by the name she goes by; the registration number is in her pedigree.
    dam: parentNameOf(profile?.dam),
    sire: parentNameOf(profile?.sire),
    bred:
      carrying === undefined
        ? undefined
        : {
            date: carrying.record.date,
            method: carrying.record.method,
            // A straw with no bull named is not a sire worth a sentence.
            sire: carryingSire === "Straw from the tank" ? undefined : carryingSire,
          },
    lastHeat: kind === "cow" || kind === "heifer" ? lastHeat?.observedAt : undefined,
    lastCalf:
      lastCalving === undefined
        ? undefined
        : {
            name: lastCalfAnimal?.name,
            // The calf's own record first: a calving saved as "unknown" stays that way.
            sex: lastCalfAnimal?.sex ?? lastCalving.calfSex,
            bornOn: lastCalving.date,
            lost: !producedLiveCalf(lastCalving),
            twins: lastCalving.twin !== undefined,
          },
    // What a growing or a market animal is judged by; a cow's weight is in her history.
    lastWeight:
      lastWeight === undefined || kind === "cow" || kind === "heifer"
        ? undefined
        : { lb: lastWeight.weightLb, on: lastWeight.date },
  });

  return (
    <PageBody>
      {/* Her name and the news in one navy block. The mark is her ear tag,
          what somebody at the chute reads. */}
      <AnimalHeader
        badge={tag}
        mark={<AnimalFace {...faceOf(animal, title)} size="md" />}
        title={title}
        chip={
          animal.safetyLevel >= 4 ? (
            <SafetyBadge level={animal.safetyLevel} size="compact" />
          ) : undefined
        }
        // A customer's cow says whose she is under her name (the herd's own go by name).
        facts={belongsTo === undefined ? "" : `Belongs to ${belongsTo}`}
        news={news}
        share={[
          ...(belongsTo === undefined ? [] : [`Belongs to ${belongsTo}`]),
          ...story,
          ...(where === "" ? [] : [`In ${where}.`]),
        ]}
        action={<HeroEdit onClick={() => setEditing(true)} />}
      >
        {/* Why she is a handful, said before anybody opens her gate — the one
            part of the old Overview that cannot wait behind a disclosure. */}
        {animal.safetyLevel >= 4 &&
        animal.safetyNotes !== undefined &&
        animal.safetyNotes !== "" ? (
          <p className="text-sm text-danger">{animal.safetyNotes}</p>
        ) : null}
        {due === undefined ? null : (
          <PregnancyMeter due={due} gestationDays={gestationDays} asOf={asOf} />
        )}
      </AnimalHeader>

      <AnimalStory sentences={story} />

      <HerdPanels
        only="color"
        animal={animal}
        animals={animals}
        propertyId={propertyId}
        actorId={actorId}
      />

      <Deeper
        animal={animal}
        recordName={title}
        they={they.possessive}
        profile={profile}
        profiles={profiles}
        outsiders={outsiders}
        zone={zone}
        breeding={breeding}
        propertyId={propertyId}
        actorId={actorId}
        papers={
          <PapersCard
            record={papers}
            sire={parentLinkOf(profile?.sire)}
            dam={parentLinkOf(profile?.dam)}
            structure={profile?.structure}
            sale={
              lastSale === undefined
                ? undefined
                : {
                    price: formatMoney(lastSale.price),
                    soldTo:
                      lastSale.counterpartyId === undefined
                        ? undefined
                        : ownerText(owners.get(lastSale.counterpartyId)),
                  }
            }
          />
        }
        byYear={<BreedingByYear rows={breedingRows} />}
      />

      {here === undefined && !working ? null : (
        <WhereBlock
          they={they}
          zones={zones}
          zone={here?.zone}
          label={where}
          since={here?.assignment.periodFrom}
          now={asOf}
          // In a stall with nowhere to go out to: said here, beside the button that fixes it.
          note={
            working && outside === undefined && inside !== undefined
              ? "No pen or pasture"
              : undefined
          }
          moveHref={working ? logHref("move", animal.id, pathname) : undefined}
        />
      )}

      <AnimalActions
        animal={animal}
        propertyId={propertyId}
        actorId={actorId}
        state={{ cattleClass: kind, bred: due !== undefined }}
      />

      {animal.ownership !== "client" ||
      animal.sex !== "female" ||
      animal.status === "departed" ? null : (
        <div className="flex flex-wrap gap-2">
          <CalfBornButton
            cows={[animal]}
            label={(cow) => ownedName(cow, owner)}
            propertyId={propertyId}
            actorId={actorId}
            customerName={
              contacts.find((contact) => contact.id === animal.ownerId)?.name ?? "the customer"
            }
            email={contacts.find((contact) => contact.id === animal.ownerId)?.emails[0]?.address}
            preselect={animal.id}
          />
        </div>
      )}

      {editing ? (
        <Modal
          placement="side"
          title={`Edit ${title}`}
          description="Her tags, color and marks, name, birthday and where she is."
          onClose={() => setEditing(false)}
        >
          <AnimalEditor
            animal={animal}
            owner={owner}
            animals={animals}
            propertyId={propertyId}
            actorId={actorId}
            onSaved={() => {
              show({ message: "Saved", tone: "success" });
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
        </Modal>
      ) : null}

      <ComingUpSection rows={ahead} />

      <HistorySection rows={past} name={title} />

      <HerdPanels
        only="herd"
        animal={animal}
        animals={animals}
        propertyId={propertyId}
        actorId={actorId}
      />
    </PageBody>
  );
}

/**
 * How far along a bred cow is, from the calving date the breeding records
 * already project (`projectedDueDate`) and the gestation length on file.
 */
function PregnancyMeter({
  due,
  gestationDays,
  asOf,
}: {
  readonly due: Date;
  readonly gestationDays: number;
  readonly asOf: Date;
}) {
  const DAY = 86_400_000;
  const start = due.getTime() - gestationDays * DAY;
  const day = Math.floor((asOf.getTime() - start) / DAY);
  const left = Math.round((due.getTime() - asOf.getTime()) / DAY);
  const detail =
    left < 0
      ? `Due ${-left} days ago`
      : left === 0
        ? "Due today"
        : `Day ${Math.max(day, 0)} of ${gestationDays} · due ${due.toLocaleDateString("en-US", { day: "numeric", month: "short" })}`;
  return (
    <div className="max-w-md">
      <Meter
        value={gestationDays <= 0 ? 0 : day / gestationDays}
        tone="action"
        label="Pregnancy"
        detail={detail}
      />
    </div>
  );
}

/**
 * Her details, one tap from the top of her page (CATTLE-R32, look K5).
 *
 * A row of chips under her story, always showing: pedigree, registrations and
 * genetics first, then money, the description and handling details, the
 * weight figures (gain, 205-day), the breeding records and the photos. A tap
 * opens that view right under the row and a second tap closes it; nothing is
 * open until somebody asks. The view is in the address (`#papers`), so a link
 * to one opens it.
 */
// Every table the page draws from, so it paints once with all of it: a page
// that drew as each read landed said "No pen or pasture" for a beat and then
// moved everything under it (0.04 to 0.07 of layout shift at tablet width).
const READS: readonly LocalStoreName[] = [
  "animals",
  "contacts",
  "cattleProfiles",
  "externalAnimals",
  "zones",
  "zoneAssignments",
  "healthRecords",
  "breedingRecords",
  "calvingRecords",
  "weightRecords",
  "heatRecords",
  "saleRecords",
];

const DEEPER = [
  { id: "pedigree", label: "Pedigree" },
  { id: "papers", label: "Registrations" },
  { id: "genetics", label: "Genetics" },
  { id: "finance", label: "Money" },
  { id: "details", label: "Details" },
  { id: "weights", label: "Weights" },
  { id: "breeding", label: "Breeding" },
  { id: "photos", label: "Photos" },
] as const;

type DeeperView = (typeof DEEPER)[number]["id"];

function Deeper({
  animal,
  recordName,
  they,
  papers,
  byYear,
  profile,
  profiles,
  outsiders,
  zone,
  breeding,
  propertyId,
  actorId,
}: {
  readonly animal: Animal;
  /** How the photos and papers name her: her title on the page. */
  readonly recordName: string;
  /** "Her" or "His", for the row's name. */
  readonly they: string;
  /** Her papers as the old herd sheets had them: leads the registrations view. */
  readonly papers: ReactNode;
  /** Her breeding year by year: leads the breeding view. */
  readonly byYear: ReactNode;
  readonly profile: CattleProfile | undefined;
  /** Everything on file, so the parents can settle what this animal is. */
  readonly profiles: readonly CattleProfile[];
  readonly outsiders: readonly ExternalAnimal[];
  readonly zone: Zone | undefined;
  readonly breeding: ResolvedComposition;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  function render(active: DeeperView): ReactNode {
    if (active === "pedigree") {
      return (
        <Pedigree animal={animal} profile={profile} propertyId={propertyId} actorId={actorId} />
      );
    }
    if (active === "papers") {
      return (
        <div className="flex flex-col gap-density">
          {papers}
          <OfficialIdSection animal={animal} propertyId={propertyId} actorId={actorId} />
          <HealthPapersSection animal={animal} propertyId={propertyId} actorId={actorId} />
          <Registrations
            animal={animal}
            profile={profile}
            propertyId={propertyId}
            actorId={actorId}
          />
          {/* The papers and what it is are the same conversation (#15). */}
          <BreedField
            animal={animal}
            profile={profile}
            profiles={profiles}
            propertyId={propertyId}
            actorId={actorId}
          />
          <BreedComposition
            animal={animal}
            profile={profile}
            propertyId={propertyId}
            actorId={actorId}
          />
        </div>
      );
    }
    if (active === "genetics") {
      return (
        <GeneticsPanel
          profile={profile}
          animalId={animal.id}
          profiles={profiles}
          outsiders={outsiders}
          propertyId={propertyId}
          actorId={actorId}
          customerOwned={animal.ownership === "client"}
        />
      );
    }
    if (active === "finance") return <FinanceTab animal={animal} propertyId={propertyId} />;
    if (active === "details") {
      return (
        <Overview
          animal={animal}
          profile={profile}
          zone={zone}
          breeding={breeding}
          propertyId={propertyId}
          actorId={actorId}
        />
      );
    }
    if (active === "weights")
      return <WeightsTab animal={animal} propertyId={propertyId} actorId={actorId} />;
    if (active === "breeding") {
      return (
        <div className="flex flex-col gap-density">
          {byYear}
          <BreedingTab animal={animal} propertyId={propertyId} />
        </div>
      );
    }
    return (
      <PhotoPanel
        propertyId={propertyId}
        actorId={actorId}
        ownerEntity="Animal"
        ownerId={animal.id}
        recordName={recordName}
      />
    );
  }

  return (
    <DetailChips label={`${they} details`} views={DEEPER}>
      {render}
    </DetailChips>
  );
}

/**
 * What anyone needs before they open her gate, then what she looks like.
 *
 * Handling leads because it is the part of this page that keeps people safe.
 * Name, tag and sex are not repeated here — the header already says them —
 * and an empty field is left out rather than drawn as a dash, so what is on
 * screen is only what somebody has actually said.
 */
function Overview({
  animal,
  profile,
  zone,
  breeding,
  propertyId,
  actorId,
}: {
  readonly animal: Animal;
  readonly profile: CattleProfile | undefined;
  readonly zone: Zone | undefined;
  readonly breeding: ResolvedComposition;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const [editing, setEditing] = useState(false);

  const handling = [
    { label: "Why", value: animal.safetyNotes },
    { label: "Care instructions", value: animal.customInstructions },
    { label: "Pen instructions", value: zone?.customInstructions },
  ].filter((item) => item.value !== undefined && item.value !== "");

  const details = [
    {
      label: "Date of birth",
      value:
        animal.dob === undefined
          ? undefined
          : `${birthDateLabel(animal.dob)}${animal.dobIsEstimate ? " (estimated)" : ""}`,
    },
    { label: "Status", value: animal.status },
    { label: "Ownership", value: animal.ownership === "own" ? "Ours" : "Client" },
    {
      label: "Breed",
      value:
        breeding.composition.length === 0 ? (
          animal.breed
        ) : (
          <span className="flex flex-col gap-0.5">
            <span>{describeComposition(breeding.composition)}</span>
            {/* Said out loud, because "79.57% Maine, off the AMAA papers" and
                "roughly three-quarters Maine, worked out from her parents"
                are different claims, and the first is the one a buyer checks. */}
            <span className="text-sm text-muted">{describeCompositionSource(breeding)}</span>
          </span>
        ),
    },
    { label: "Papers", value: profile !== undefined && isPapered(profile) ? "Papered" : "None" },
    { label: "Horns", value: hornsOf(profile, animal) },
    { label: "Color", value: animal.color ?? profile?.color },
    { label: "Marks", value: animal.marks ?? profile?.markings, wide: true },
  ].filter((item) => item.value !== undefined && item.value !== "");

  return (
    <div className="flex flex-col gap-density">
      <Section title="Handling">
        <div className="flex flex-col gap-3">
          <SafetyBadge level={animal.safetyLevel} />
          {handling.length === 0 ? null : <DetailList columns={1} items={handling} />}
        </div>
      </Section>

      <Section
        title="Details"
        actions={
          <Button variant="ghost" aria-haspopup="dialog" onClick={() => setEditing(true)}>
            Edit description
          </Button>
        }
      >
        <DetailList items={details} />
      </Section>

      {editing ? (
        <Description
          // Keyed on the profile so the form remounts when one arrives. Its
          // fields seed from `profile` at mount, and the profile is read from
          // the local store a tick after the animal is — without this the
          // description would seed from nothing and then quietly save a
          // blank over what was there.
          key={profile?.id ?? "new"}
          animal={animal}
          profile={profile}
          propertyId={propertyId}
          actorId={actorId}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </div>
  );
}

/**
 * The papers (spec §5.2, issue #15).
 *
 * An animal can be registered in several associations at once, which is
 * ordinary for show cattle, so this is a list rather than a pair of fields.
 * Adding one creates the profile record if there is not one yet — nobody
 * should have to know that a sidecar exists.
 *
 * Registrations are editable in place rather than remove-and-re-add. A
 * transposed digit in a registration number is the single likeliest mistake
 * on this screen, and making the fix go through a delete confirmation that
 * warns about phone calls to the association trains people to click past the
 * warning that matters (§4.5 clause 3). The form is a side panel, so opening
 * it never pushes the list down the page.
 */
function Registrations({
  animal,
  profile,
  propertyId,
  actorId,
}: {
  readonly animal: Animal;
  readonly profile: CattleProfile | undefined;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const profiles = useMutations<CattleProfile>(
    "cattleProfiles",
    "cattleProfiles",
    cattleProfileSchema,
    propertyId,
    actorId,
  );
  const { show } = useToast();
  const confirmDelete = useConfirmDelete();

  /** Whether the panel is open. */
  const [open, setOpen] = useState(false);
  const [association, setAssociation] = useState<Association>("Maine-Anjou");
  const [regNumber, setRegNumber] = useState("");
  const [registeredName, setRegisteredName] = useState("");
  const [tattoo, setTattoo] = useState("");
  /** The registration being edited, keyed as it is stored. Absent while adding. */
  const [editingKey, setEditingKey] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const registrations = profile?.registrations ?? [];
  const keyOf = (entry: Registration) => `${entry.association}:${entry.regNumber}`;

  function reset() {
    setOpen(false);
    setEditingKey(undefined);
    setAssociation("Maine-Anjou");
    setRegNumber("");
    setRegisteredName("");
    setTattoo("");
    setError(undefined);
  }

  function startAdd() {
    reset();
    setOpen(true);
  }

  function startEdit(entry: Registration) {
    setEditingKey(keyOf(entry));
    setAssociation(entry.association);
    setRegNumber(entry.regNumber);
    setRegisteredName(entry.registeredName ?? "");
    setTattoo(entry.tattoo ?? "");
    setError(undefined);
    setOpen(true);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);

    if (regNumber.trim() === "") {
      setError("A registration needs its number");
      return;
    }

    // One set of papers per association. On an edit, the row being edited is
    // not its own duplicate.
    const clash = registrations.find(
      (existing) => existing.association === association && keyOf(existing) !== editingKey,
    );
    if (clash !== undefined) {
      setError(`Already registered with ${association}. Remove that one first.`);
      return;
    }

    const entry: Registration = {
      association,
      regNumber: regNumber.trim(),
      ...(registeredName.trim() === "" ? {} : { registeredName: registeredName.trim() }),
      ...(tattoo.trim() === "" ? {} : { tattoo: tattoo.trim() }),
    };

    setBusy(true);
    try {
      const next =
        editingKey === undefined
          ? [...registrations, entry]
          : // The EPD snapshot is not on this form, so it is carried across
            // rather than dropped: an EPD is what was true on the day it was
            // quoted, and losing it to a typo fix loses the day too.
            registrations.map((existing) =>
              keyOf(existing) === editingKey ? { ...existing, ...entry } : existing,
            );

      const result =
        profile === undefined
          ? await profiles.create({
              animalId: animal.id,
              breedComposition: [],
              registrations: next,
            } as never)
          : await profiles.update(profile.id, {
              registrations: next,
            } as Partial<CattleProfile>);

      if (!result.ok) {
        setError(
          result.error.kind === "validation"
            ? humanizeValidationMessage(result.error.issues[0]?.message ?? "That is not valid")
            : "Could not save that",
        );
        return;
      }

      show({
        message:
          editingKey === undefined
            ? `${association} registration added`
            : `${association} registration updated`,
        tone: "success",
      });
      reset();
    } finally {
      setBusy(false);
    }
  }

  /**
   * Dropping a set of papers (§4.5 clause 3).
   *
   * Confirmed, and worded so the consequence is the one that actually
   * matters: the record here goes, the certificate in the folder does not,
   * and getting a registration reinstated with an association is a phone call
   * rather than an undo.
   */
  async function remove(entry: Registration) {
    if (profile === undefined) return;

    const confirmed = await confirmDelete({
      tier: "standard",
      recordName: `${entry.association} ${entry.regNumber}`,
      entity: "registration",
      dependents: [],
      action: "Remove",
      consequence: `${animal.name ?? "This animal"} will no longer show as registered with ${entry.association}. The paper certificate is unaffected.`,
    });
    if (!confirmed) return;

    await profiles.update(profile.id, {
      registrations: registrations.filter((existing) => keyOf(existing) !== keyOf(entry)),
    } as Partial<CattleProfile>);
    show({ message: "Registration removed", tone: "danger" });
  }

  const editing = registrations.find((entry) => keyOf(entry) === editingKey);
  const formId = useId();

  return (
    <Section
      title="Registrations"
      // §12 decision 1: the associations expose nothing programmatically, so
      // these are typed in by hand — which is why editing them is cheap.
      description={registrations.length === 0 ? undefined : `${registrations.length} on file`}
      actions={
        <Button aria-haspopup="dialog" onClick={startAdd}>
          <PlusIcon />
          Add registration
        </Button>
      }
    >
      {registrations.length === 0 ? (
        <p className="text-sm text-muted">No papers recorded.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
          {registrations.map((entry) => (
            <li key={keyOf(entry)} className="flex items-center gap-2 py-2 pl-4 pr-1">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate font-semibold text-ink">
                  {entry.association} <span className="gf-numeric">{entry.regNumber}</span>
                </span>
                {entry.registeredName === undefined && entry.tattoo === undefined ? null : (
                  <span className="truncate text-sm text-muted">
                    {[
                      entry.registeredName,
                      entry.tattoo === undefined ? undefined : `Tattoo ${entry.tattoo}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                )}
              </span>
              <Button
                variant="ghost"
                aria-haspopup="dialog"
                aria-label={`Edit ${entry.association} ${entry.regNumber}`}
                onClick={() => startEdit(entry)}
              >
                Edit
              </Button>
            </li>
          ))}
        </ul>
      )}

      {open ? (
        <Modal
          placement="side"
          title={editingKey === undefined ? "Add registration" : "Edit this registration"}
          onClose={reset}
          footer={
            <>
              <Button variant="primary" type="submit" form={formId} busy={busy}>
                {editingKey === undefined ? "Add registration" : "Save registration"}
              </Button>
              <Button onClick={reset}>Cancel</Button>
              {editing === undefined ? null : (
                // The panel closes first, so the confirmation is the only
                // dialog on screen rather than a second one stacked on this.
                <Button
                  variant="danger"
                  className="ml-auto"
                  onClick={() => {
                    reset();
                    void remove(editing);
                  }}
                >
                  Remove
                </Button>
              )}
            </>
          }
        >
          <form
            id={formId}
            onSubmit={(event) => void submit(event)}
            className="flex flex-col gap-density"
          >
            <Select
              label="Association"
              value={association}
              onChange={(event) => setAssociation(event.target.value as Association)}
              options={ASSOCIATIONS.map((value) => ({ value, label: value }))}
            />
            <TextInput
              label="Registration number"
              numeric
              value={regNumber}
              onChange={(event) => setRegNumber(event.target.value)}
              {...(error === undefined ? {} : { error })}
              required
            />
            <TextInput
              label="Registered name"
              hint="Only if it differs from the barn name."
              value={registeredName}
              onChange={(event) => setRegisteredName(event.target.value)}
            />
            <TextInput
              label="Tattoo"
              value={tattoo}
              onChange={(event) => setTattoo(event.target.value)}
            />
          </form>
        </Modal>
      ) : null}
    </Section>
  );
}

/**
 * Horn status, color and markings (§5.2).
 *
 * These are how you tell one black baldy from the next black baldy in a pen of
 * eleven, which is why they are here rather than in a notes field. Horn status
 * is the one with consequences — a horned animal is a different proposition in
 * a trailer and at a show — so it is a field, not a sentence in the markings.
 */
function Description({
  animal,
  profile,
  propertyId,
  actorId,
  onClose,
}: {
  readonly animal: Animal;
  readonly profile: CattleProfile | undefined;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly onClose: () => void;
}) {
  const profiles = useMutations<CattleProfile>(
    "cattleProfiles",
    "cattleProfiles",
    cattleProfileSchema,
    propertyId,
    actorId,
  );
  const animalMutations = useMutations<Animal>(
    "animals",
    "animals",
    animalSchema,
    propertyId,
    actorId,
  );
  const { records: herd } = useRecords<Animal>("animals", { propertyId });
  const { show } = useToast();

  const [hornStatus, setHornStatus] = useState(hornsOf(profile, animal) ?? "");
  // Structure and the papers' embryo and birth weight: the same facts the old
  // herd sheets kept for every cow, ours or a customer's. Each is optional.
  const [embryo, setEmbryo] = useState(
    profile?.embryo === undefined ? "" : profile.embryo ? "yes" : "no",
  );
  const [embryoOn, setEmbryoOn] = useState(toDateInput(profile?.embryoTransferOn));
  const [birthWeight, setBirthWeight] = useState(
    profile?.birthWeightLb === undefined ? "" : String(profile.birthWeightLb),
  );
  const [highTailHead, setHighTailHead] = useState(
    profile?.structure?.highTailHead === undefined
      ? ""
      : profile.structure.highTailHead
        ? "yes"
        : "no",
  );
  const [calfSize, setCalfSize] = useState(profile?.structure?.calfSize ?? "");
  const [depth, setDepth] = useState(profile?.structure?.depth ?? "");
  const [length, setLength] = useState(profile?.structure?.length ?? "");
  // Color, marks and breed live on the animal now (0054); the papers' own
  // color is the fallback for a cow described before then.
  const [color, setColor] = useState(animal.color ?? profile?.color ?? "");
  const [markings, setMarkings] = useState(animal.marks ?? profile?.markings ?? "");
  const [breed, setBreed] = useState(animal.breed ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  // The save button sits in the panel's footer, outside the form, and names
  // the form so Enter in a field and the button are the same submit.
  const formId = useId();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    setBusy(true);

    // Blank clears the field rather than storing an empty string: "" and
    // "nobody has said" read identically on the page but sort and filter
    // differently everywhere else.
    const structure = {
      highTailHead: highTailHead === "" ? undefined : highTailHead === "yes",
      calfSize: calfSize.trim() === "" ? undefined : calfSize.trim(),
      depth: depth.trim() === "" ? undefined : depth.trim(),
      length: length.trim() === "" ? undefined : length.trim(),
    };
    const hasStructure = Object.values(structure).some((value) => value !== undefined);
    const patch = {
      hornStatus: hornStatus === "" ? undefined : (hornStatus as HornStatus),
      embryo: embryo === "" ? undefined : embryo === "yes",
      embryoTransferOn: embryo === "yes" ? fromDateInput(embryoOn) : undefined,
      birthWeightLb: birthWeight.trim() === "" ? undefined : Number(birthWeight),
      structure: hasStructure ? structure : undefined,
    };
    const identity = {
      color: color.trim() === "" ? undefined : color.trim(),
      marks: markings.trim() === "" ? undefined : markings.trim(),
      breed: breed.trim() === "" ? undefined : breed.trim(),
    };
    if (identity.color === undefined) {
      setBusy(false);
      setError("Give her color.");
      return;
    }
    if (herdClash({ ...animal, ...identity }, herd, animal.id) !== undefined) {
      setBusy(false);
      setError(
        "Another in this herd has the same tag, color and marks. Add marks that tell them apart.",
      );
      return;
    }

    try {
      const saved = await animalMutations.update(animal.id, identity);
      if (!saved.ok) {
        setError("Could not save that");
        return;
      }
      const result =
        profile === undefined
          ? await profiles.create({
              animalId: animal.id,
              breedComposition: [],
              registrations: [],
              ...patch,
            } as never)
          : await profiles.update(profile.id, patch as Partial<CattleProfile>);

      if (!result.ok) {
        setError(
          result.error.kind === "validation"
            ? humanizeValidationMessage(result.error.issues[0]?.message ?? "That is not valid")
            : "Could not save that",
        );
        return;
      }
      show({ message: "Description saved", tone: "success" });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      placement="side"
      title="Description"
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" type="submit" form={formId} busy={busy}>
            Save description
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-density"
      >
        <Select
          label="H/S/P"
          hint="Horned, scurred or polled. Dehorned only where a record already says so."
          value={hornStatus}
          placeholder="Not recorded"
          onChange={(event) => setHornStatus(event.target.value as HornStatus | "")}
          options={[
            ...HORN_CHOICES,
            ...(profile?.hornStatus === "dehorned" ? ["dehorned" as const] : []),
          ].map((value) => ({ value, label: HORN_LABELS[value] }))}
        />
        <Select
          label="Embryo"
          hint="Born of an embryo transfer, when known."
          value={embryo}
          placeholder="Not recorded"
          onChange={(event) => setEmbryo(event.target.value)}
          options={[
            { value: "yes", label: "Yes" },
            { value: "no", label: "No" },
          ]}
        />
        {embryo === "yes" ? (
          <TextInput
            label="Transfer date"
            type="date"
            value={embryoOn}
            onChange={(event) => setEmbryoOn(event.target.value)}
          />
        ) : null}
        <TextInput
          label="Birth weight (lb)"
          inputMode="decimal"
          hint="For a cow not born here. A calf born here reads her calving record."
          value={birthWeight}
          onChange={(event) => setBirthWeight(event.target.value)}
        />
        <Select
          label="High tail head"
          value={highTailHead}
          placeholder="Not recorded"
          onChange={(event) => setHighTailHead(event.target.value)}
          options={[
            { value: "yes", label: "Yes" },
            { value: "no", label: "No" },
          ]}
        />
        <TextInput
          label="Size of calves"
          hint="Small, average, tall, average/tall."
          value={calfSize}
          onChange={(event) => setCalfSize(event.target.value)}
        />
        <TextInput
          label="Depth"
          hint="Tight, average, deep."
          value={depth}
          onChange={(event) => setDepth(event.target.value)}
        />
        <TextInput
          label="Length"
          hint="Short, average, long."
          value={length}
          onChange={(event) => setLength(event.target.value)}
        />
        <TextInput
          label="Color"
          required
          hint="Black, red, roan, black baldie."
          value={color}
          onChange={(event) => setColor(event.target.value)}
        />
        <TextArea
          label="Marks"
          rows={3}
          hint="Brands, build, markings. H122 brand, white face, the scar over the left hip."
          value={markings}
          onChange={(event) => setMarkings(event.target.value)}
        />
        <TextInput
          label="Breed"
          hint="As the owner tells it. The papers' breed makeup is under Papers."
          value={breed}
          onChange={(event) => setBreed(event.target.value)}
        />

        {error === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
