"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { Button, EmptyState, PageBody, PageHeader, useToast } from "@galaxy-farm/ui";
import { displayName, type Animal, type Contact, type Ulid } from "@galaxy-farm/core";
import {
  breedingGroupSchema,
  canBe,
  gatherTank,
  groupDropOffSchema,
  inferAncestorSexes,
  pedigreeGaps,
  plannedMatingSchema,
  rankSires,
  sireBreedsOf,
  tankLocation,
  withoutTankBulls,
  type BreedingGroup,
  type BreedingMethod,
  type BreedingRecord,
  type CalvingRecord,
  type CattleProfile,
  type ExternalAnimal,
  type GroupDropOff,
  type ParentRef,
  type PlannedMating,
  type PlannerCow,
  type SemenInventory,
  type SireCandidate,
} from "@galaxy-farm/module-cattle";

import { Pane, PICK_LIST, PickRow } from "@/app/(admin)/admin/breeding/_components/pane";
import { SirePane } from "@/app/(admin)/admin/breeding/_components/sire-pane";
import {
  analyzePairing,
  cowsToBreed,
  groupCows,
  groupPlanFor,
  replacePlan,
  seasonOf,
} from "@/app/(admin)/admin/breeding/_components/workspace-logic";

import { labelerFor } from "@/lib/cattle-names";

import { coatResolver } from "@/lib/coat";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";
import { usePedigreeSource } from "@/lib/pedigree-source";
import { breedingSire, parseSire, sireValue, type SireLookup } from "@/lib/sires";

/**
 * The breeding workspace (spec §5.2): one desk screen for the seasonal job.
 *
 * Breeding is decided once a year, at a desk, with the catalog, the ancestors
 * and the tank all open at once — and on the old screens that meant three tabs
 * and a whiteboard. Here it is three panes read left to right: which cows need
 * a bull this season, which bull, and what the calf would be. The last pane
 * answers with the pairing planner's own functions, boiled down to one line
 * each; the planner itself, with its Punnett squares, stays on the breeding
 * log for anybody who wants the working.
 *
 * "Plan this mating" writes a planned mating through the same mutation the
 * genetic roadmap uses, so the plan shows up there and becomes the breeding
 * record in one tap when the cow is actually bred.
 */

const LINK = "text-sm font-medium text-action underline underline-offset-4";

const LINKS: readonly { href: string; label: string }[] = [
  { href: "/admin/cattle/ancestors", label: "Ancestors" },
  { href: "/admin/cattle/supplies", label: "Semen tank" },
  { href: "/admin/cattle/catalog", label: "Catalog" },
  { href: "/admin/cattle/roadmap", label: "Long-term roadmap" },
];

/** The picker value a plan's sire reads back as — the straw, if it named one. */
function planKey(plan: PlannedMating | undefined): string | undefined {
  if (plan === undefined) return undefined;
  if (plan.semenInventoryId !== undefined) return sireValue("straw", plan.semenInventoryId);
  if (plan.bullId !== undefined) return sireValue("bull", plan.bullId);
  if (plan.sireExternalId !== undefined) return sireValue("external", plan.sireExternalId);
  return undefined;
}

/** One row of the cow list: a season cow of ours, or a cow in an open group. */
interface CowRow {
  readonly animal: Animal;
  readonly name: string;
  readonly line: string;
  readonly section: string;
  readonly ownerContactId?: Ulid | undefined;
  /** Her season plan (ours only). */
  readonly plan?: PlannedMating | undefined;
  /** Her open group, and the drop-off she came on for a customer's cow. */
  readonly group?: BreedingGroup | undefined;
  readonly drop?: GroupDropOff | undefined;
  /** The sire key her saved plan points at, from either kind of plan. */
  readonly plannedKey?: string | undefined;
}

/**
 * On a phone the panes stack, so each pick would leave the next step a long
 * scroll away. Bring the next pane up; a desk shows all three already.
 */
function revealNext(label: string) {
  if (typeof window === "undefined" || window.innerWidth >= 1024) return;
  document
    .querySelector(`section[aria-label="${label}"]`)
    ?.scrollIntoView?.({ behavior: "smooth", block: "start" });
}

const groupPlanKey = (plan: { semenInventoryId?: Ulid | undefined } | undefined) =>
  plan?.semenInventoryId === undefined ? undefined : sireValue("straw", plan.semenInventoryId);

export function BreedingWorkspace({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const query = { propertyId };
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: profiles } = useRecords<CattleProfile>("cattleProfiles", query);
  const { records: outsiders } = useRecords<ExternalAnimal>("externalAnimals", query);
  const { records: breedings } = useRecords<BreedingRecord>("breedingRecords", query);
  const { records: calvings } = useRecords<CalvingRecord>("calvingRecords", query);
  const { records: plans } = useRecords<PlannedMating>("plannedMatings", query);
  const { records: straws } = useRecords<SemenInventory>("semenInventory", query);
  const { records: groups } = useRecords<BreedingGroup>("breedingGroups", query);
  const { records: drops } = useRecords<GroupDropOff>("groupDropOffs", query);
  const { records: contacts } = useRecords<Contact>("contacts", query);

  // The roadmap's own mutation: one write path for a planned mating.
  const plansApi = useMutations<PlannedMating>(
    "plannedMatings",
    "plannedMatings",
    plannedMatingSchema,
    propertyId,
    actorId,
  );
  // The group screen's own writes, so the bull shows on breeding day.
  const groupApi = useMutations<BreedingGroup>(
    "breedingGroups",
    "breedingGroups",
    breedingGroupSchema,
    propertyId,
    actorId,
  );
  const dropApi = useMutations<GroupDropOff>(
    "groupDropOffs",
    "groupDropOffs",
    groupDropOffSchema,
    propertyId,
    actorId,
  );
  const { show } = useToast();

  const now = useMemo(() => new Date(), []);
  const season = seasonOf(now);
  const label = useMemo(() => labelerFor(contacts), [contacts]);

  const rows: CowRow[] = useMemo(() => {
    const inGroups = groupCows({ groups, drops, animals });
    const groupOf = new Map(inGroups.map((entry) => [entry.animal.id, entry]));
    const season = cowsToBreed({ animals, profiles, breedings, calvings, plans, now }).map(
      (entry): CowRow => {
        const grouped = groupOf.get(entry.animal.id);
        return {
          animal: entry.animal,
          name: label(entry.animal),
          line: grouped === undefined ? entry.line : `${entry.line} · ${grouped.group.name}`,
          section: "Our cows",
          plan: entry.plan,
          group: grouped?.group,
          plannedKey: planKey(entry.plan) ?? groupPlanKey(grouped?.plan),
        };
      },
    );
    const ours = new Set(season.map((row) => row.animal.id));
    const customers = inGroups
      .filter((entry) => entry.drop !== undefined && !ours.has(entry.animal.id))
      .map((entry): CowRow => ({
        animal: entry.animal,
        name: label(entry.animal),
        line: [entry.animal.color, entry.animal.status === "expected" ? "Not here yet" : undefined]
          .filter(Boolean)
          .join(" · "),
        section: entry.group.name,
        ownerContactId: entry.drop?.ownerId ?? entry.animal.ownerId,
        group: entry.group,
        drop: entry.drop,
        plannedKey: groupPlanKey(entry.plan),
      }));
    return [...season, ...customers];
  }, [animals, profiles, breedings, calvings, plans, groups, drops, label, now]);

  const [cowId, setCowId] = useState<Ulid | undefined>();
  // Undefined means "whatever her plan says", so picking a planned cow shows
  // her planned bull without a second tap.
  const [sireKey, setSireKey] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const cow = rows.find((entry) => entry.animal.id === cowId) ?? rows[0];
  const chosenKey = sireKey ?? cow?.plannedKey;

  const profileOf = useMemo(
    () => new Map(profiles.map((profile) => [profile.animalId, profile])),
    [profiles],
  );
  const outsiderOf = useMemo(
    () => new Map(outsiders.map((outsider) => [outsider.id, outsider])),
    [outsiders],
  );
  const lookup: SireLookup = useMemo(
    () => ({ animals, outsiders, straws }),
    [animals, outsiders, straws],
  );

  /** A sire's tests, or undefined when there is no record to read them off. */
  const testsOf = (ref: ParentRef | undefined) =>
    ref === undefined
      ? undefined
      : ref.kind === "animal"
        ? profileOf.get(ref.id)?.geneticTests
        : outsiderOf.has(ref.id)
          ? (outsiderOf.get(ref.id)?.geneticTests ?? [])
          : undefined;

  const hornOf = (ref: ParentRef | undefined) =>
    ref === undefined
      ? undefined
      : ref.kind === "animal"
        ? profileOf.get(ref.id)?.hornStatus
        : outsiderOf.get(ref.id)?.hornStatus;

  const source = usePedigreeSource({ animals, profiles, outsiders });
  const coats = useMemo(() => coatResolver({ profiles, outsiders }), [profiles, outsiders]);

  // Every bull the farm could use, before any cow is considered.
  const sexes = useMemo(
    () => inferAncestorSexes(outsiders, [...profiles, ...outsiders]),
    [outsiders, profiles],
  );
  const candidates: SireCandidate[] = useMemo(() => {
    const info = (ref: ParentRef) => {
      if (ref.kind === "animal") {
        const bull = animals.find((animal) => animal.id === ref.id);
        const profile = profileOf.get(ref.id);
        return bull === undefined
          ? undefined
          : {
              name: displayName(bull),
              breeds: sireBreedsOf(profile ?? {}),
              tests: profile?.geneticTests,
            };
      }
      const outsider = outsiderOf.get(ref.id);
      return outsider === undefined
        ? undefined
        : {
            name: outsider.name,
            breeds: sireBreedsOf(outsider),
            tests: outsider.geneticTests ?? [],
          };
    };
    const tank = gatherTank(
      straws.map((straw) => ({
        id: straw.id,
        sireName: straw.sireName,
        strawsOnHand: straw.strawsOnHand,
        sireAnimalId: straw.sireAnimalId,
        sireExternalId: straw.sireExternalId,
        ownerContactId: straw.ownerContactId,
        notes: straw.notes,
        location: tankLocation(straw),
      })),
      info,
    );
    const bulls: SireCandidate[] = animals
      .filter((a) => a.species === "cattle" && a.sex === "male" && a.status === "active")
      .map((bull) => ({
        key: sireValue("bull", bull.id),
        name: displayName(bull),
        ref: { kind: "animal", id: bull.id },
        breeds: sireBreedsOf(profileOf.get(bull.id) ?? {}),
        tests: profileOf.get(bull.id)?.geneticTests,
        straws: [],
        origin: "bull",
      }));
    const papers: SireCandidate[] = outsiders
      .filter((entry) => canBe(sexes.get(entry.id), "male"))
      .map((entry) => ({
        key: sireValue("external", entry.id),
        name: entry.name,
        ref: { kind: "external", id: entry.id },
        breeds: sireBreedsOf(entry),
        tests: entry.geneticTests ?? [],
        straws: [],
        origin: "papers",
      }));
    return [...tank, ...withoutTankBulls([...bulls, ...papers], tank)];
  }, [animals, outsiders, straws, sexes, profileOf, outsiderOf]);

  const plannerCow: PlannerCow | undefined =
    cow === undefined
      ? undefined
      : {
          ref: { kind: "animal", id: cow.animal.id },
          name: cow.name,
          tests: profileOf.get(cow.animal.id)?.geneticTests,
          ownerContactId: cow.ownerContactId,
        };
  const ranked = useMemo(
    () =>
      plannerCow === undefined
        ? []
        : rankSires(
            // A cow is never her own sire, and never offered to herself.
            candidates.filter((c) => !(c.ref?.kind === "animal" && c.ref.id === plannerCow.ref.id)),
            plannerCow,
            source,
          ),
    // plannerCow is rebuilt every render; its parts are what matter.
    [candidates, cow?.animal.id, cow?.ownerContactId, profileOf, source],
  );
  const gaps = plannerCow === undefined ? [] : pedigreeGaps(plannerCow, source);

  const choice = chosenKey === undefined ? undefined : parseSire(chosenKey);
  const sire = choice === undefined ? undefined : breedingSire(choice, lookup);
  const rankedChoice = ranked.find((entry) => entry.candidate.key === chosenKey);
  const sireRef: ParentRef | undefined =
    sire?.bullId !== undefined
      ? { kind: "animal", id: sire.bullId }
      : sire?.sireExternalId !== undefined
        ? { kind: "external", id: sire.sireExternalId }
        : undefined;
  const damRef: ParentRef | undefined =
    cow === undefined ? undefined : { kind: "animal", id: cow.animal.id };

  const pairing =
    sireRef === undefined || damRef === undefined
      ? undefined
      : analyzePairing({
          sireRef,
          damRef,
          sireTests: testsOf(sireRef),
          damTests: testsOf(damRef),
          sireCoat: coats.of(sireRef),
          damCoat: coats.of(damRef),
          sireHorn: hornOf(sireRef),
          damHorn: hornOf(damRef),
          source,
        });

  // The list's screening is the rule; the pairing's refusal says it in words.
  const blockedWhy =
    rankedChoice?.standing === "blocked" ? rankedChoice.problems.join(". ") : pairing?.refusal;
  const cowName = cow?.name;
  const sireName = sire?.sireName;
  const alreadyPlanned = cow?.plannedKey !== undefined && cow.plannedKey === chosenKey;
  const pickedStraw =
    choice?.kind === "straw" ? straws.find((entry) => entry.id === choice.id) : undefined;

  async function planMating() {
    if (cow === undefined || choice === undefined || sire === undefined) return;
    if (blockedWhy !== undefined) return;
    // A straw or a catalog bull is AI; a bull standing here is natural service.
    const method: BreedingMethod = choice.kind === "bull" ? "natural" : "AI";
    const sireFields = {
      semenInventoryId: sire.semenInventoryId,
      bullId: sire.bullId,
      sireExternalId: sire.sireExternalId,
    };

    setBusy(true);
    try {
      let ok = true;
      if (cow.drop === undefined) {
        // Her open plan is re-pointed rather than doubled: two open plans for
        // one cow is a question the roadmap cannot answer for anybody.
        const result =
          cow.plan === undefined
            ? await plansApi.create({
                damId: cow.animal.id,
                method,
                ...Object.fromEntries(
                  Object.entries(sireFields).filter(([, value]) => value !== undefined),
                ),
                targetSeason: season,
                planStatus: "open",
              } as never)
            : await plansApi.update(cow.plan.id, { method, ...sireFields });
        ok = result.ok;
      }

      // In a group, the plan also goes where breeding day reads it.
      if (ok && cow.group !== undefined && choice.kind !== "bull") {
        const holder = cow.drop ?? cow.group;
        const next = groupPlanFor({
          animalId: cow.animal.id,
          sireName,
          straw: pickedStraw,
          previous: holder.cows?.find((plan) => plan.animalId === cow.animal.id),
        });
        const cows = replacePlan(holder.cows, next);
        const result =
          cow.drop !== undefined
            ? await dropApi.update(cow.drop.id, { cows })
            : await groupApi.update(cow.group.id, { cows });
        ok = result.ok;
      }

      if (!ok) {
        show({ message: "Could not save that plan", tone: "danger" });
        return;
      }
      setSireKey(undefined);
      show({
        message: `Planned: ${cowName ?? "her"} × ${sireName ?? "this bull"}`,
        tone: "success",
      });
    } finally {
      setBusy(false);
    }
  }

  const planned = rows.filter(
    (entry) => entry.plannedKey !== undefined || entry.plan !== undefined,
  ).length;
  const strawCount = straws
    .filter((straw) => straw.ownerContactId === undefined)
    .reduce((sum, straw) => sum + straw.strawsOnHand, 0);
  const sections = [...new Set(rows.map((row) => row.section))];

  return (
    <PageBody>
      <div className="flex flex-col gap-density">
        <PageHeader
          eyebrow="Business"
          title={`Breeding · ${season}`}
          subtitle={`${planned} of ${rows.length} cows planned · ${strawCount} straw${strawCount === 1 ? "" : "s"} in the tank`}
          meta={
            <nav aria-label="Breeding records" className="flex flex-wrap gap-x-4 gap-y-1">
              {LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`${LINK} inline-flex min-h-target items-center`}
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          }
        />

        <div className="flex flex-wrap items-start gap-density">
          <Pane
            label="Cows to breed"
            title="1 · Cows to breed"
            line="Ours that are open or calving soon, and every cow in an open group"
          >
            {rows.length === 0 ? (
              <EmptyState
                title="No cows to breed"
                detail="Every cow is carrying past the season, and no group is open."
              />
            ) : (
              <div className={PICK_LIST}>
                {sections.map((section) => (
                  <section key={section} aria-label={section} className="flex flex-col">
                    <h3 className="border-t border-rule bg-canvas px-4 py-2 text-sm font-semibold text-ink first:border-t-0">
                      {section}
                    </h3>
                    <ul className="flex flex-col">
                      {rows
                        .filter((row) => row.section === section)
                        .map((entry) => (
                          <PickRow
                            key={entry.animal.id}
                            title={entry.name}
                            line={entry.line}
                            chip={
                              entry.plannedKey === undefined && entry.plan === undefined
                                ? { label: "To plan", tone: "neutral" }
                                : { label: "Planned", tone: "calm" }
                            }
                            selected={entry.animal.id === cow?.animal.id}
                            onPick={() => {
                              setCowId(entry.animal.id);
                              setSireKey(undefined);
                              revealNext("Pick a sire");
                            }}
                          />
                        ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </Pane>

          <SirePane
            cowName={cowName}
            ranked={ranked}
            gaps={gaps}
            outsiders={outsiders}
            selected={chosenKey}
            onPick={(key) => {
              setSireKey(key);
              revealNext("This pairing");
            }}
          />

          <Pane
            label="This pairing"
            title={
              cowName === undefined || sireName === undefined
                ? "3 · The pairing"
                : `3 · ${cowName} × ${sireName}`
            }
            line="Predicted from both pedigrees"
          >
            {cow === undefined || choice === undefined ? (
              <p className="px-4 py-3 text-sm text-muted">Pick a cow and a sire.</p>
            ) : (
              <>
                {pairing === undefined ? (
                  // A straw typed in by name only: there is nobody on file to
                  // walk a pedigree from, and saying "no shared ancestors"
                  // would only mean nobody looked.
                  <p className="px-4 py-3 text-sm text-action">
                    This straw isn&apos;t linked to a bull on file, so his defects and kinship
                    can&apos;t be checked.{" "}
                    <Link
                      href={`/admin/cattle/catalog?text=${encodeURIComponent(sireName ?? "")}`}
                      className="underline"
                    >
                      Find him in the catalog
                    </Link>
                    , then link the straw in the{" "}
                    <Link href="/admin/cattle/supplies" className="underline">
                      Semen tank
                    </Link>
                    .
                  </p>
                ) : (
                  <dl className="flex flex-col">
                    {pairing.facts.map((fact) => (
                      <div
                        key={fact.label}
                        className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 border-t border-rule px-4 py-3 first:border-t-0"
                      >
                        <dt className="text-sm text-muted">{fact.label}</dt>
                        <dd
                          className={
                            "text-right text-sm font-semibold " +
                            (fact.tone === "danger"
                              ? "text-danger"
                              : fact.tone === "action"
                                ? "text-action"
                                : "text-ink")
                          }
                        >
                          {fact.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}

                <div className="flex flex-col gap-2 border-t border-rule px-4 py-3">
                  {blockedWhy === undefined ? null : (
                    <p
                      role="alert"
                      className="rounded-density bg-danger/10 px-3 py-2 text-sm text-danger"
                    >
                      {blockedWhy}
                    </p>
                  )}
                  <Button
                    variant="primary"
                    block
                    busy={busy}
                    disabled={alreadyPlanned || blockedWhy !== undefined}
                    onClick={() => void planMating()}
                  >
                    {blockedWhy !== undefined
                      ? "Can't plan this pairing"
                      : alreadyPlanned
                        ? "Planned"
                        : cow.plannedKey === undefined && cow.plan === undefined
                          ? "Plan this mating"
                          : "Change her plan"}
                  </Button>
                  <span className="text-sm text-muted">
                    {cow.drop !== undefined
                      ? `Goes on her plan in ${cow.group?.name ?? "the group"}, for breeding day.`
                      : cow.group !== undefined
                        ? `Goes on the roadmap and her plan in ${cow.group.name}.`
                        : "Goes on the roadmap; recorded as bred from there."}
                  </span>
                </div>
              </>
            )}
          </Pane>
        </div>
      </div>
    </PageBody>
  );
}
